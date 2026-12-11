package config

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"time"

	commonhelpers "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/darkphotonKN/barrowspire-server/game-service/auth"
	grpcauth "github.com/darkphotonKN/barrowspire-server/game-service/grpc/auth"
	grpccharacter "github.com/darkphotonKN/barrowspire-server/game-service/grpc/character"
	grpcitems "github.com/darkphotonKN/barrowspire-server/game-service/grpc/items"
	grpcwallet "github.com/darkphotonKN/barrowspire-server/game-service/grpc/wallet"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/chatbus"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components/metrics"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/gameserver"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/handoff"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/hubocc"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/lootlockout"
	matchqueue "github.com/darkphotonKN/barrowspire-server/game-service/internal/match_queue"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/matchmaker"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/partypresence"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/partystore"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/quest"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/queuemetrics"
	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"
	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/redis/go-redis/v9"
)

// Downstreams are the gRPC addresses ("host:port") of the services game-service
// calls. They come from env, so the same binary runs natively (localhost:<port>),
// in compose, or in Kubernetes (<service>:<port>).
type Downstreams struct {
	Auth      string
	Items     string
	Character string
	// Wallet is where a run's purchases are debited (FS-9JV5K §B, ADR-0093)
	Wallet string
}

/**
* Sets up API prefix route and all routers.
*
* The returned close func waits for the matchmaker to remove this pod's
* liveness key, then releases every downstream connection; call it on
* shutdown, before redis is closed.
**/
func SetupRouter(ctx context.Context, db *sqlx.DB, addrs Downstreams, ch *amqp.Channel, redisClient redis.UniversalClient, pod Pod, party PartySettings, outbox game.OutboxWriter, outboxWaker game.OutboxWaker, devTestRoom bool) (*gin.Engine, func() error, error) {
	// gin.Default() with its access logger swapped: the default one writes the
	// raw query, and the WebSocket connect carries the bearer token in it
	router := gin.New()
	router.Use(AccessLogger(gin.DefaultWriter), gin.Recovery())

	// CORS for the game service's client surface, including the WebSocket handshake
	router.Use(GameCORS(
		commonhelpers.GetEnvString("ENVIRONMENT", "development"),
		AllowedOrigins(),
	))

	// base route
	api := router.Group("/api")

	// --- QUEST DEFINITIONS ---
	// read and validated before anything else is built: a faulty definition
	// stops game-service starting, naming its file and fault (FS-VHYYH §A R1, R6)
	quests, err := loadQuestCatalogue()
	if err != nil {
		return nil, nil, err
	}
	slog.Info("quest definitions loaded", "quests", quests.Len())

	// --- DOWNSTREAM CLIENTS ---
	authClient, err := grpcauth.NewClient(addrs.Auth)
	if err != nil {
		return nil, nil, err
	}
	itemsClient, err := grpcitems.NewClient(addrs.Items)
	if err != nil {
		return nil, nil, errors.Join(err, authClient.Close())
	}
	characterClient, err := grpccharacter.NewClient(addrs.Character)
	if err != nil {
		return nil, nil, errors.Join(err, authClient.Close(), itemsClient.Close())
	}
	walletClient, err := grpcwallet.NewClient(addrs.Wallet)
	if err != nil {
		return nil, nil, errors.Join(err, authClient.Close(), itemsClient.Close(), characterClient.Close())
	}
	conns := []io.Closer{authClient, itemsClient, characterClient, walletClient}
	closeAll := func() error {
		var errs []error
		for _, c := range conns {
			errs = append(errs, c.Close())
		}
		return errors.Join(errs...)
	}

	// --- GAME SERVER SETUP ---

	// -- match maker --
	matchQueueRedis := matchqueue.NewRedis(redisClient)
	matchAnnouncer := handoff.NewRedis(redisClient)
	// a random match's size is its own setting, apart from the party cap
	// (FS-R82NV §Change: Party cap 3, match size its own setting S2; ADR-0091)
	// the queue the matchmaker reads is wrapped to set the depth gauge and time
	// each match's wait, leaving the matchmaker itself untouched
	measuredQueue := queuemetrics.Wrap(matchQueueRedis, pod.ID, metrics.MatchmakingQueueDepth, metrics.MatchmakingWaitSeconds)
	matchmaker := matchmaker.NewMatchmaker(party.MatchSize, pod.ID, measuredQueue, matchAnnouncer)

	// outbox is built once in main and shared with the worker that drains it;
	// the worker is woken once match-end rows commit
	gameService := game.NewService(db, outbox, outboxWaker, game.DefaultSettlementRetry(ctx), itemsClient)
	// the process's one fact outlet: every run and field publishes what
	// certainly happened in it, and a consumer (the quest module) subscribes
	// here, once, before the worlds run (FS-VHYYH §B R10, ADR-0122)
	factOutlet := facts.NewOutlet()
	// the quest module: each seated character's quest state, kept in this
	// service's own tables, and the quest commands (FS-VHYYH §C, §D, §E R36;
	// ADR-0121). The server is built with it and it is bound to the server
	// before anything connects. A turn-in pays its items through
	// items-service, its gold through wallet-service and its experience
	// through character-service, as the member (FS-VHYYH §F, ADR-0123)
	questModule := quest.NewModule(quests, quest.NewRepository(db), quest.Payers{
		Bag: itemsClient, Purse: walletClient, Progression: characterClient,
	})
	// its only source of progress: every fact, counted on the publishing
	// world's loop (FS-VHYYH §B R10, §E R33, ADR-0122 Decision 6)
	factOutlet.Subscribe(questModule)
	// the one announcer: the matchmaker publishes create steps with it, the
	// server publishes handoff steps to the other pods. FS-K2HKP §Requirements 20.
	// the game service also settles every field visit through the same
	// match-end outbox write. FS-X2F2H §F R39, ADR-0031.
	server, err := gameserver.NewServer(ctx, authClient, matchmaker, gameService, itemsClient, characterClient, pod.ID, pod.Addr, matchAnnouncer,
		gameserver.WithVisitSettler(gameService),
		gameserver.WithFactOutlet(factOutlet),
		gameserver.WithQuests(questModule),
		// the world channel rides the same Redis the matchmaker and handoff use (FS-5SH4G R13)
		gameserver.WithChatBus(chatbus.NewRedis(redisClient)),
		// the party cap, PARTY_SIZE; parties live in the same Redis (FS-R82NV §Change: Party cap 3,
		// match size its own setting S1, FS-NCC9J R1)
		gameserver.WithPartySize(party.Cap),
		gameserver.WithPartyStore(partystore.NewRedis(redisClient)),
		// the presence index and the pod inbox ride it too: invites reach players on other pods
		// (FS-R82NV R7, R9)
		gameserver.WithPresence(partypresence.NewRedis(redisClient)),
		// a fresh connection is sent to the pod still holding its member only while that pod
		// heartbeats; the matchmaker's Redis owns the pod:alive key (FS-MCYWK R4)
		gameserver.WithPodLiveness(matchQueueRedis),
		gameserver.WithHubOccupancy(hubocc.NewRedis(redisClient)),
		gameserver.WithPodInbox(chatbus.NewRedis(redisClient)),
		// notification-service's mail arrivals ride it too: mail_arrived to HUB-world players
		// (FS-1GZGD R42, ADR-0045)
		gameserver.WithMailArrivals(chatbus.NewRedis(redisClient)),
		// off unless main says ENVIRONMENT is development (FS-BDRTJ R1)
		gameserver.WithDevTestRoom(devTestRoom),
		// a run's purchases are paid by a wallet debit (FS-9JV5K §B, ADR-0093)
		gameserver.WithWallet(walletClient),
		// a reset at the Confessor is charged and refunded through the same client
		// (FS-8RZ51 §Change: A reset at the Confessor U9, U18)
		gameserver.WithResetPurse(walletClient),
		// a tomb's personal containers claim each character's lockout in the same Redis
		// (FS-RSRDG §Change: Tomb loot 2026-12-06, ADR-0119)
		gameserver.WithLootLockouts(lootlockout.NewRedis(redisClient)),
	)
	if err != nil {
		return nil, nil, errors.Join(fmt.Errorf("game server: %w", err), closeAll())
	}
	// the quest module asks the server where its members stand and sends
	// them their quest lists through it
	questModule.Bind(server, server)
	// the saver writes what the trackers count back to the database, off
	// every loop, until shutdown (FS-VHYYH §E R34)
	go questModule.Run(ctx)

	// -- routes --
	router.GET("/game/ws", auth.WSAuthMiddleware(authClient), server.HandleWebSocketConnection)
	// the same handler under /<pod name>/, for a path-routing ingress that sends
	// each pod's prefix to that pod and cannot rewrite the path
	if pod.Name != "" {
		router.GET("/"+pod.Name+"/game/ws", auth.WSAuthMiddleware(authClient), server.HandleWebSocketConnection)
	}

	// --- HEALTH CHECK ---
	api.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"status":  "ok",
			"service": "game-service",
		})
	})

	// TODO: Add game specific routes
	// gameRoutes := api.Group("/game")
	// gameRoutes.GET("/items", gameHandler.GetItems)

	// shutdown waits for the matchmaker to delete this pod's liveness key while
	// redis is still open (FS-K2HKP §Requirements 3), bounded so a stuck redis
	// cannot hold up exit, then releases the downstream connections
	shutdown := func() error {
		// parties first: the hub's loop closes the registry, then unseats the presence index,
		// while redis is still open (FS-NCC9J; parties themselves live on, ADR-0037)
		select {
		case <-server.PartiesClosed():
		case <-time.After(partiesCloseWait):
			slog.Warn("party registry not closed in time")
		}
		select {
		case <-matchmaker.Stopped():
		case <-time.After(matchmakerStopTimeout):
			slog.Warn("matchmaker did not stop in time, pod alive key left to expire")
		}
		// the pod's lifetime has ended, so held settlements stop retrying; an
		// attempt under way may still commit, so let it finish before the
		// database closes (FS-GV8WN §C R10)
		gameService.Drain()
		// quest progress counted and not yet saved, while the database is
		// still open (FS-VHYYH §E R34), bounded so a stuck database cannot
		// hold up exit
		flushCtx, cancelFlush := context.WithTimeout(context.Background(), questFlushTimeout)
		if err := questModule.Flush(flushCtx); err != nil {
			slog.Warn("quest progress not all saved at shutdown", "error", err)
		}
		cancelFlush()
		return closeAll()
	}

	return router, shutdown, nil
}

// a little over the matchmaker's own delete timeout
const matchmakerStopTimeout = 3 * time.Second

// how long shutdown waits for the quest module's last save
const questFlushTimeout = 3 * time.Second

// how long shutdown waits for the hub's loop to close the party registry
const partiesCloseWait = 3 * time.Second
