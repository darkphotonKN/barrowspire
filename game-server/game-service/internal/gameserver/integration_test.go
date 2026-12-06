package gameserver

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/auth"
	itemspb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	commonhelpers "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	grpcauth "github.com/darkphotonKN/barrowspire-server/game-service/grpc/auth"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/matchmaker"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/messaging"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var (
	ErrPlayerNotConnected     = errors.New("player not connected")
	ErrBroadcastFailed        = errors.New("broadcast failed")
	ErrAllPlayersFailed       = errors.New("broadcast failed for all players")
	ErrPartialBroadcastFailed = errors.New("broadcast partially failed")
)

// MockAuthClient for testing
type MockAuthClient struct{}

func (m *MockAuthClient) GetMember(ctx context.Context, req *pb.GetMemberRequest) (*pb.Member, error) {
	return &pb.Member{
		Id:    req.Id,
		Name:  "TestUser",
		Email: "test@test.com",
	}, nil
}

func (m *MockAuthClient) ValidateToken(ctx context.Context, req *pb.ValidateTokenRequest) (*pb.ValidateTokenResponse, error) {
	return &pb.ValidateTokenResponse{
		Valid:    true,
		MemberId: uuid.New().String(),
	}, nil
}

// MockEventEmitter for testing
type MockEventEmitter struct{}

// PublishSettlement: this fake records only the run's end.
func (m *MockEventEmitter) PublishSettlement(_ context.Context, _ *types.RawSettlement, _ func()) {}

func (m *MockEventEmitter) PublishMatchComplete(ctx context.Context, data *types.RawMatchState) {}

// MockItemsClient for testing
type MockItemsClient struct{}

func (m *MockItemsClient) CreateWeapon(ctx context.Context, req *itemspb.CreateWeaponRequest) (*itemspb.Weapon, error) {
	return &itemspb.Weapon{
		Id:           uuid.New().String(),
		RarityId:     "common",
		AttackPower:  15,
		CriticalRate: 0.1,
		WeaponType:   "sword",
		Description:  "A test weapon",
	}, nil
}

func (m *MockItemsClient) GetWeaponWithTemplateByID(ctx context.Context, req *itemspb.GetWeaponRequest) (*itemspb.WeaponDetail, error) {
	return &itemspb.WeaponDetail{
		Id:             req.Id,
		RarityId:       "common",
		AttackPower:    15,
		CriticalRate:   0.1,
		WeaponType:     "sword",
		Description:    "A test weapon",
		ItemTemplateId: "test-template",
		ItemName:       "Test Sword",
		ItemCode:       "TEST_SWORD",
		IconUrl:        "/icons/test-sword.png",
		RequiredLevel:  1,
		BaseSellPrice:  100,
		BaseBuyPrice:   200,
	}, nil
}

func (m *MockItemsClient) ListWeaponsWithTemplate(ctx context.Context) (*itemspb.ListWeaponsResponse, error) {
	return &itemspb.ListWeaponsResponse{
		Weapons: []*itemspb.WeaponDetail{},
	}, nil
}

func (m *MockItemsClient) ListArmorsWithTemplate(ctx context.Context) (*itemspb.ListArmorsResponse, error) {
	return &itemspb.ListArmorsResponse{
		Armors: []*itemspb.ArmorDetail{},
	}, nil
}

func (m *MockItemsClient) ListConsumablesWithTemplate(ctx context.Context) (*itemspb.ListConsumablesResponse, error) {
	return &itemspb.ListConsumablesResponse{
		Consumables: []*itemspb.ConsumableDetail{},
	}, nil
}

func (m *MockItemsClient) GetLoadout(ctx context.Context, req *itemspb.GetLoadoutRequest) (*itemspb.GetLoadoutResponse, error) {
	return &itemspb.GetLoadoutResponse{}, nil
}

func (m *MockItemsClient) GetLoadoutWithItems(ctx context.Context, req *itemspb.GetLoadoutWithItemsRequest) (*itemspb.GetLoadoutWithItemsResponse, error) {
	return &itemspb.GetLoadoutWithItemsResponse{}, nil
}

func (m *MockItemsClient) CheckOutRunGear(ctx context.Context, req *itemspb.CheckOutRunGearRequest) (*itemspb.CheckOutRunGearResponse, error) {
	return &itemspb.CheckOutRunGearResponse{Loadout: &itemspb.GetLoadoutWithItemsResponse{}}, nil
}

func (m *MockItemsClient) ListItemRarities(ctx context.Context) (*itemspb.ListItemRaritiesResponse, error) {
	return nil, nil
}

func (m *MockItemsClient) ListItemInstances(ctx context.Context, req *itemspb.ListItemInstancesRequest) (*itemspb.ListItemInstancesResponse, error) {
	return &itemspb.ListItemInstancesResponse{}, nil
}

func (m *MockItemsClient) ListItemTemplates(ctx context.Context) (*itemspb.ListItemTemplatesResponse, error) {
	return &itemspb.ListItemTemplatesResponse{
		Items: []*itemspb.ItemTemplate{},
	}, nil
}

type mockQueueService struct {
	mu              sync.Mutex
	players         []*types.Player
	matchedChan     chan matchmaker.MatchStart
	handoffChan     chan matchmaker.MatchStart
	statusChan      chan matchmaker.QueueStatus
	QueueStatusChan chan matchmaker.QueueStatus

	// removals the queue was asked for, and what to fail them with
	removed   []uuid.UUID
	removeErr error

	// what reading a queued player's character fails with
	queuedErr error
}

func (m *mockQueueService) removedPlayers() []uuid.UUID {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]uuid.UUID(nil), m.removed...)
}

func NewMockQueueService() *mockQueueService {
	return &mockQueueService{
		players:         make([]*types.Player, 0),
		matchedChan:     make(chan matchmaker.MatchStart),
		handoffChan:     make(chan matchmaker.MatchStart),
		statusChan:      make(chan matchmaker.QueueStatus),
		QueueStatusChan: make(chan matchmaker.QueueStatus),
	}
}
func (m *mockQueueService) JoinQueue() {}

func (m *mockQueueService) GetQueueStatusChan(context.Context) chan matchmaker.QueueStatus {
	return m.QueueStatusChan
}

// PlayerJoinQueue accumulates players and emits a match once matchSize have queued,
// mirroring what the real queue service does on its ticker.
func (m *mockQueueService) PlayerJoinQueue(_ context.Context, player *types.Player) error {
	const matchSize = 2

	m.mu.Lock()
	// refuse a double join the way the real queue does
	for _, queued := range m.players {
		if queued.ID == player.ID {
			m.mu.Unlock()
			return fmt.Errorf("mock queue : %w", matchmaker.ErrPlayerAlreadyQueued)
		}
	}
	m.players = append(m.players, player)

	if len(m.players) < matchSize {
		m.mu.Unlock()
		return nil
	}

	matched := m.players[:matchSize]
	m.players = m.players[matchSize:]
	m.mu.Unlock()

	// every mock-queued player is on the test server's pod, so the match has
	// no handoff, as on one replica
	players := make([]matchmaker.MatchStartPlayer, 0, len(matched))
	for _, player := range matched {
		players = append(players, matchmaker.MatchStartPlayer{ID: player.ID, Pod: testPodID, Character: player.Character})
	}
	match := matchmaker.MatchStart{PodID: testPodID, Step: matchmaker.MatchStepCreate, Players: players}

	// matchedChan is unbuffered and the server reads it from its own loop.
	go func() { m.matchedChan <- match }()

	return nil
}

func (m *mockQueueService) PlayerRemoveQueue(_ context.Context, player *types.Player) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.removed = append(m.removed, player.ID)
	if m.removeErr != nil {
		return m.removeErr
	}
	for i, queued := range m.players {
		if queued.ID == player.ID {
			m.players = append(m.players[:i], m.players[i+1:]...)
			break
		}
	}
	return nil
}
func (m *mockQueueService) MatchQueue() {}

// QueuedCharacter answers from the players still waiting in the mock queue.
func (m *mockQueueService) QueuedCharacter(_ context.Context, playerID uuid.UUID) (uuid.UUID, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.queuedErr != nil {
		return uuid.Nil, false, m.queuedErr
	}
	for _, queued := range m.players {
		if queued.ID == playerID {
			return queued.Character.ID, true, nil
		}
	}
	return uuid.Nil, false, nil
}

func (m *mockQueueService) GetHandoffChan(context.Context) chan matchmaker.MatchStart {
	return m.handoffChan
}
func (m *mockQueueService) Start(context.Context) {
	// no need to really start during testing
}

func (m *mockQueueService) GetMatchedChan(context.Context) chan matchmaker.MatchStart {
	return m.matchedChan
}

/**
* testing cross module functionality and behaviors.
**/

// TODO: doesn't work atm, FIX
// TestServerHubSessionIntegration tests the full flow
// message sent to client sends to Server →  Hub routes →  Session receives
// func TestServerHubSessionIntegration(t *testing.T) {
// 	mockAuthClient := &MockAuthClient{}
// 	mockQueue := NewMockQueueService()
// 	mockEventEmitter := &MockEventEmitter{}
// 	mockItemsClient := &MockItemsClient{}
// 	server := newTestServer(t, context.Background(), mockAuthClient, mockQueue, mockEventEmitter, mockItemsClient, newFakeCharacters())
//
// 	// create test players
// 	player1 := &types.Player{
// 		ID:       uuid.New(),
// 		Username: "TestPlayer1",
// 	}
//
// 	player2 := &types.Player{
// 		ID:       uuid.New(),
// 		Username: "TestPlayer2",
// 	}
//
// 	testPlayers := []*types.Player{player1, player2}
//
// 	// create game session through server
// 	session := server.CreateGameSession(testPlayers)
// 	session.TestMessageSpy = make(chan types.Message)
//
// 	require.NotNil(t, session, "Session should be created")
//
// 	// give goroutines time to start
// 	time.Sleep(100 * time.Millisecond)
//
// 	// clean up at end
// 	defer session.Shutdown()
//
// 	// send a game action message that should be routed to session
// 	clientMsg := types.Message{
// 		Action: string(constants.ActionMove),
// 		Payload: map[string]interface{}{
// 			"session_id": session.ID.String(),
// 			"player_id":  player1.ID.String(),
// 			"vx":         1.0,
// 			"vy":         0.5,
// 		},
// 	}
//
// 	clientPackage := types.ClientPackage{
// 		Message: clientMsg,
// 		Conn:    nil, // no real connection needed for this test
// 	}
//
// 	// simulating websocket server, send to servers channel
// 	// hub should received it at this point
//
// 	server.serverChan <- clientPackage
//
// 	// the game Session should receive the message after hub reroutes it
// 	select {
// 	case receivedPackage := <-session.MessageCh:
// 		assert.Equal(t, string(constants.ActionMove), receivedPackage.Message.Action)
// 		assert.Equal(t, session.ID.String(), receivedPackage.Message.Payload["session_id"])
// 		assert.Equal(t, 1.0, receivedPackage.Message.Payload["vx"])
// 		fmt.Printf("Session received message: %+v\n", receivedPackage.Message)
// 	case <-time.After(2 * time.Second):
// 		t.Fatal("Message was not routed to session within timeout")
// 	}
// }

func registerTestConn(s *Server, conn *websocket.Conn, player *types.Player) chan interface{} {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.connToPlayer[conn] = player
	s.players[player.ID] = player

	msgCh := make(chan interface{}, 10)
	s.msgChan[conn] = msgCh
	return msgCh
}

func TestQueueFindGameFlow(t *testing.T) {
	mockAuthClient := &MockAuthClient{}
	mockQueue := NewMockQueueService()
	mockEventEmitter := &MockEventEmitter{}
	mockItemsClient := &MockItemsClient{}
	server := newTestServer(t, context.Background(), mockAuthClient, mockQueue, mockEventEmitter, mockItemsClient, newFakeCharacters(), testPodID, testPodAddr, noopAnnouncer{})

	playerCount := 10
	var wg sync.WaitGroup
	wg.Add(playerCount)

	for i := 1; i <= playerCount; i++ {
		// all ten walk from the spawn to the Spire's door at once before asking
		// to descend, since find_game is refused anywhere else (FS-0XMCP
		// §Requirements 12). Players pass through each other in the hub, so the
		// whole crowd stands at the door (FS-0XMCP §Requirements 26, 30).
		fakeConn := &websocket.Conn{}
		player := &types.Player{ID: uuid.New(), Username: fmt.Sprintf("Player%d", i), Character: types.CharacterInPlay{ID: uuid.New(), Class: "mage", Name: fmt.Sprintf("Player%d", i), Level: 1}}
		msgCh := registerTestConn(server, fakeConn, player)
		_, err := server.JoinHub(fakeConn, player.Character)
		require.NoError(t, err)
		hub := headForSpireGate(t, server, fakeConn, player.ID)

		go func(idx int) {
			defer wg.Done()

			arrived := time.After(spireGateWalk)
			for !hub.AtGate(player.ID, components.GateDestinationSpire) {
				select {
				case <-arrived:
					t.Errorf("Player%d never reached the Spire's door", idx)
					return
				case <-time.After(20 * time.Millisecond):
				}
			}

			// the crowd's arrivals filled the writer during the walk; a full
			// one drops the reply
			drainWriter(msgCh)
			server.serverChan <- types.ClientPackage{
				Message: types.Message{
					Action: string(constants.ActionFindGame),
					Payload: map[string]interface{}{
						"ID":       player.ID,
						"Username": player.Username,
					},
				},
				Conn: fakeConn,
			}

			timeout := time.After(10 * time.Second)
			for {
				select {
				case msg := <-msgCh:
					msgMessage, ok := msg.(types.Message)
					if !ok {
						continue
					}
					// matched: the player is told they are now in a run
					if msgMessage.Action == string(constants.ActionWorldEntered) &&
						msgMessage.Payload["world_type"] == string(types.WorldTypeRun) {
						return
					}
					// queue_status 继续等待
				case <-timeout:
					t.Errorf("Player%d was never put into a run", idx)
					return
				}
			}
		}(i)
	}

	wg.Wait()
	time.Sleep(3 * time.Second)

	server.mu.RLock()
	sessionCount := len(server.sessions)
	fields := len(server.fields)
	server.mu.RUnlock()

	// runs, plus the hub world and the field channels the server builds at
	// startup (FS-X2F2H §Requirements 4, FS-T1V3G §A R1, FS-W7RM2 §A R3)
	expectedSessions := playerCount/2 + 1 + fields
	assert.Equal(t, expectedSessions, sessionCount)
	fmt.Println("total games created", expectedSessions)
}

type Conn struct{}

func (c *Conn) WriteJSON(v interface{}) error {
	fmt.Println("Mock WriteJSON")
	return nil
}

func TestSenderToBroadcastToPlayerList(t *testing.T) {
	testCases := []struct {
		name          string                    // test case name
		setupPlayers  func(*Server) []uuid.UUID // function to setup players
		action        constants.Action          // action to test
		payload       map[string]interface{}    // message content
		expectedError error                     // expected error (defined with errors.New())
		errorContains string                    // text that error message should contain (for more detailed checking)
	}{
		{
			name: "broadcast to all connected players - success",
			setupPlayers: func(s *Server) []uuid.UUID {
				// scenario: all players have connections
				player1 := &types.Player{ID: uuid.New(), Username: "Player1"}
				player2 := &types.Player{ID: uuid.New(), Username: "Player2"}
				player3 := &types.Player{ID: uuid.New(), Username: "Player3"}

				// simulate establishing connections and message channels
				conn1 := &websocket.Conn{} // 這裡需要實際的 mock connection
				conn2 := &websocket.Conn{}
				conn3 := &websocket.Conn{}

				s.mu.Lock()
				s.connToPlayer[conn1] = player1
				s.connToPlayer[conn2] = player2
				s.connToPlayer[conn3] = player3
				s.msgChan[conn1] = make(chan interface{}, 10)
				s.msgChan[conn2] = make(chan interface{}, 10)
				s.msgChan[conn3] = make(chan interface{}, 10)
				s.mu.Unlock()

				return []uuid.UUID{player1.ID, player2.ID, player3.ID}
			},
			action: constants.ActionFindGame,
			payload: map[string]interface{}{
				"info": "Game found, starting match",
			},
			expectedError: nil, // should not have error
		},
		{
			name: "broadcast to disconnected players - should error",
			setupPlayers: func(s *Server) []uuid.UUID {
				// scenario: players created but no connections
				player1 := uuid.New()
				player2 := uuid.New()
				player3 := uuid.New()

				// don't setup connections, simulate disconnected players
				return []uuid.UUID{player1, player2, player3}
			},
			action: constants.ActionFindGame,
			payload: map[string]interface{}{
				"info": "Test broadcast to disconnected players",
			},
			expectedError: ErrAllPlayersFailed, // use predefined error constant
			errorContains: "broadcast failed for 3 players",
		},
		{
			name: "broadcast to mixed connected/disconnected players",
			setupPlayers: func(s *Server) []uuid.UUID {
				// scenario: some players have connections, some don't
				player1 := &types.Player{ID: uuid.New(), Username: "ConnectedPlayer"}
				player2 := uuid.New() // player without connection
				player3 := uuid.New() // player without connection

				conn1 := &websocket.Conn{}
				s.mu.Lock()
				s.connToPlayer[conn1] = player1
				s.msgChan[conn1] = make(chan interface{}, 10)
				s.mu.Unlock()

				return []uuid.UUID{player1.ID, player2, player3}
			},
			action: constants.ActionQueue,
			payload: map[string]interface{}{
				"current": 2,
				"total":   3,
			},
			expectedError: ErrPartialBroadcastFailed, // use predefined error constant
			errorContains: "broadcast failed for 2 players",
		},
		{
			name: "broadcast with empty player list",
			setupPlayers: func(s *Server) []uuid.UUID {
				// scenario: empty player list
				return []uuid.UUID{}
			},
			action: constants.ActionFindGame,
			payload: map[string]interface{}{
				"info": "No players to broadcast to",
			},
			expectedError: nil, // empty list should not error, just do nothing
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			authClient, err := grpcauth.NewClient(commonhelpers.GetEnvString("AUTH_ADDR", "localhost:7116"))
			require.NoError(t, err)
			t.Cleanup(func() { _ = authClient.Close() })
			mockQueue := NewMockQueueService()
			mockEventEmitter := &MockEventEmitter{}
			mockItemsClient := &MockItemsClient{}
			server := newTestServer(t, context.Background(), authClient, mockQueue, mockEventEmitter, mockItemsClient, newFakeCharacters(), testPodID, testPodAddr, noopAnnouncer{})
			playerIDs := tc.setupPlayers(server)

			newSender := messaging.NewMessageSender(server)
			err = newSender.BroadcastToPlayerList(playerIDs, types.Message{
				Action:  string(tc.action),
				Payload: tc.payload,
			})

			if tc.expectedError != nil {
				assert.Error(t, err, "Expected error for test case: %s", tc.name)
				if tc.errorContains != "" {
					assert.Contains(t, err.Error(), tc.errorContains,
						"Error message should contain: %s", tc.errorContains)
				}
			} else {
				assert.NoError(t, err, "Should not return error for test case: %s", tc.name)
			}
		})
	}
}

func TestActionConstants(t *testing.T) {
	testCases := []struct {
		action   constants.Action
		expected string
	}{
		{constants.ActionAttack, "attack"},
		{constants.ActionMove, "move"},
		{constants.ActionInteract, "interact"},
		{constants.ActionPickup, "pickup"},
		{constants.ActionDropItem, "drop_item"},
		{constants.ActionUseItem, "use_item"},
		{constants.ActionChat, "chat"},
		{constants.ActionFindGame, "find_game"},
		{constants.ActionLeaveQueue, "leave_queue"},
		{constants.ActionQueue, "queue"},
	}

	for _, tc := range testCases {
		t.Run(string(tc.action), func(t *testing.T) {
			assert.Equal(t, tc.expected, string(tc.action),
				"Action constant %s should equal %s", tc.action, tc.expected)
		})
	}
}
