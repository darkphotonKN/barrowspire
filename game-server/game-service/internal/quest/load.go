package quest

import (
	"bytes"
	"cmp"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"gopkg.in/yaml.v3"
)

/*
	Reading and validating the definition files (FS-VHYYH §A R1–R6). The file's
	shape is private to this file: the rest of the module sees only Definition.
*/

// definitionFile is one definition file as written. Every field it does not
// name is refused, so a misspelt key is never silently a missing one.
type definitionFile struct {
	ID            string            `yaml:"id"`
	Name          string            `yaml:"name"`
	Description   string            `yaml:"description"`
	Giver         string            `yaml:"giver"`
	TurnIn        string            `yaml:"turn_in"`
	Poster        string            `yaml:"poster"`
	Cadence       string            `yaml:"cadence"`
	Rarity        string            `yaml:"rarity"`
	Summary       string            `yaml:"summary"`
	Prerequisites prerequisitesFile `yaml:"prerequisites"`
	InOrder       bool              `yaml:"in_order"`
	Objectives    []objectiveFile   `yaml:"objectives"`
	Rewards       rewardsFile       `yaml:"rewards"`
	QuestLines    questLinesFile    `yaml:"quest_lines"`
	QuestItems    []questItemFile   `yaml:"quest_items"`
}

type questItemFile struct {
	ID          string `yaml:"id"`
	Name        string `yaml:"name"`
	Description string `yaml:"description"`
	Icon        string `yaml:"icon"`
}

type prerequisitesFile struct {
	Quests   []string `yaml:"quests"`
	MinLevel int      `yaml:"min_level"`
	MaxLevel int      `yaml:"max_level"`
}

type objectiveFile struct {
	Kind   string            `yaml:"kind"`
	Filter map[string]string `yaml:"filter"`
	Count  int               `yaml:"count"`
	Label  string            `yaml:"label"`
	Line   pagesFile         `yaml:"line"`
	Note   string            `yaml:"note"`
	// Delivers and Collects name a quest item by its id; Chance is nil when
	// not written, so a chance of 0 is told apart from none (FS-JSMBB R4).
	Delivers string   `yaml:"delivers"`
	Collects string   `yaml:"collects"`
	Chance   *float64 `yaml:"chance"`
	Source   string   `yaml:"source"`
}

type rewardsFile struct {
	Gold       int              `yaml:"gold"`
	Experience int              `yaml:"experience"`
	Items      []itemRewardFile `yaml:"items"`
}

type itemRewardFile struct {
	Template string `yaml:"template"`
	Quantity int    `yaml:"quantity"`
}

type questLinesFile struct {
	Offer      pagesFile `yaml:"offer"`
	TurnIn     pagesFile `yaml:"turn_in"`
	InProgress pagesFile `yaml:"in_progress"`
}

/*
pagesFile is a quest line as written (R2, R4): one passage, a string, or its
pages, a list of strings. Left out or left empty (null) it is not written.
*/
type pagesFile struct {
	written bool
	pages   []string
}

func (p *pagesFile) UnmarshalYAML(node *yaml.Node) error {
	switch node.Kind {
	case yaml.ScalarNode:
		var passage string
		if err := node.Decode(&passage); err != nil {
			return err
		}
		*p = pagesFile{written: true, pages: []string{passage}}
	case yaml.SequenceNode:
		pages := []string{}
		if err := node.Decode(&pages); err != nil {
			return err
		}
		*p = pagesFile{written: true, pages: pages}
	default:
		return fmt.Errorf("line %d: a quest line is one passage or a list of pages", node.Line)
	}
	return nil
}

// fault is why a definition is refused (FS-VHYYH §A R6, and the file's own
// shape).
type fault string

const (
	faultNotYAMLFile         fault = "not a .yaml file"
	faultUnreadable          fault = "unreadable"
	faultMissing             fault = "missing"
	faultDuplicateID         fault = "duplicate id"
	faultIDTooLong           fault = "id too long for its reward keys"
	faultUnknownNPC          fault = "unknown NPC id"
	faultUnknownFactKind     fault = "unknown fact kind"
	faultUnknownAttribute    fault = "unknown filter attribute"
	faultUnknownArchetype    fault = "unknown monster archetype"
	faultUnknownPlace        fault = "unknown place"
	faultBadFlag             fault = "filter flag neither true nor false"
	faultBadFloor            fault = "filter floor not a whole number from 1"
	faultUnknownItemTemplate fault = "unknown item template"
	faultUnknownPrerequisite fault = "prerequisite names no quest"
	faultPrerequisiteCycle   fault = "prerequisite cycle"
	faultNoObjective         fault = "no objective"
	faultCountBelowOne       fault = "count below 1"
	faultBadAmount           fault = "amount out of range"
	faultTooManyItemSlots    fault = "more item slots than a bag holds"
	faultMissingQuestLine    fault = "missing quest line"
	faultBlankPage           fault = "blank page in a quest line"
	faultTalkNamesNoNPC      fault = "npc_talked objective names no npc"
	faultLineOffTalk         fault = "line on an objective no NPC is talked to"

	// FS-JSMBB §A R4: quest items.
	faultUnknownQuestItemIcon fault = "icon outside the quest-item icon set"
	faultUnknownQuestItem     fault = "names no quest item of this quest"
	faultQuestItemOnWrongKind fault = "quest item on the wrong objective kind"
	faultChanceOffCollect     fault = "chance on an objective that collects nothing"
	faultLabelOnCollect       fault = "label on a collecting objective"
	faultSourceOffCollect     fault = "source line on an objective that collects nothing"
	faultQuestItemUnnamed     fault = "quest item named by no objective"
	faultQuestItemNamedTwice  fault = "quest item named by more than one objective"

	// FS-S7HGK §B R8: the level range and board quests.
	faultMaxBelowMin         fault = "max_level below min_level"
	faultBoardPrerequisite   fault = "quest prerequisites on a board quest"
	faultBoardTurnIn         fault = "board quest turned in away from the notice board"
	faultBoardTurnInOffBoard fault = "notice board as turn-in NPC of a quest it does not give"
	faultTalkToBoard         fault = "npc_talked objective names the notice board"
	faultPosterIsBoard       fault = "poster is the notice board"
	faultPosterOffBoard      fault = "poster on a quest that is not a board quest"
	faultBoardAsPrerequisite fault = "a board quest as a prerequisite"

	// FS-S7HGK §Change X5: the cadence, and what a withdrawal letter carries.
	faultBadCadence              fault = "cadence neither daily nor weekly"
	faultCadenceOffBoard         fault = "cadence on a quest that is not a board quest"
	faultBoardExperience         fault = "experience on a board quest"
	faultBoardTooManyRewardItems fault = "more reward items than a letter holds"

	// FS-S7HGK §Change W3: a board quest's rarity and summary.
	faultBadRarity        fault = "rarity not common, uncommon, rare, epic or legendary"
	faultRarityOffBoard   fault = "rarity on a quest that is not a board quest"
	faultSummaryOffBoard  fault = "summary on a quest that is not a board quest"
	faultSummaryTooLong   fault = "summary longer than 60 characters"
	faultSummaryLineBreak fault = "line break in a summary"
)

// maxBoardRewardItems is the most reward items a board quest may give: a
// withdrawn board quest's reward is sent as one mailbox letter, which holds
// 10 enclosures, one of them its gold, each item one (FS-S7HGK §Change X5,
// X12; ADR-0128 Decision 5; FS-1GZGD's enclosure limit).
const maxBoardRewardItems = 10 - 1

// definitionError is one fault in one file.
type definitionError struct {
	File   string
	Fault  fault
	Detail string
}

func (e *definitionError) Error() string {
	if e.Detail == "" {
		return e.File + ": " + string(e.Fault)
	}
	return e.File + ": " + string(e.Fault) + ": " + e.Detail
}

// factAttributes are the filter attributes each fact kind carries (FS-VHYYH
// §B R11); a kind absent here is no kind.
var factAttributes = map[facts.Kind][]string{
	facts.KindMonsterKilled: {facts.AttrMonster, facts.AttrElite, facts.AttrBoss, facts.AttrChampion, facts.AttrTopBoss, facts.AttrPlace, facts.AttrFloor},
	facts.KindRunEscaped:    {},
	facts.KindNPCTalked:     {facts.AttrNPC},
	facts.KindFloorPassed:   {facts.AttrFloor},
}

// flagAttributes are the attributes a fact sets to "true" or "false".
var flagAttributes = []string{facts.AttrElite, facts.AttrBoss, facts.AttrChampion, facts.AttrTopBoss}

// readFile is one file's definition, decoded.
type readFile struct {
	name       string
	definition *definitionFile
}

/**
* loadFrom reads every file at the root of fsys as one definition and validates
* them all against known: each file alone, then across files (ids,
* prerequisites). It reports every fault it finds, by file name then in the
* order found, and hands out a catalogue only when there is none.
**/
func loadFrom(fsys fs.FS, known Known) (*Catalogue, error) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, fmt.Errorf("read quest definitions: %w", err)
	}

	v := newValidator(known)
	var read []readFile
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() {
			v.refuse(name, faultNotYAMLFile, "a directory: definitions are files at the top")
			continue
		}
		if path.Ext(name) != ".yaml" {
			v.refuse(name, faultNotYAMLFile, "")
			continue
		}
		definition, err := decode(fsys, name)
		if err != nil {
			v.refuse(name, faultUnreadable, err.Error())
			continue
		}
		v.checkFile(name, definition)
		read = append(read, readFile{name: name, definition: definition})
	}

	definitions := v.checkAcrossFiles(read)
	if len(v.faults) > 0 {
		return nil, v.err()
	}
	return newCatalogue(definitions), nil
}

// decode reads one file strictly: unknown fields, a wrong type, an empty file
// and a second document are all refused.
func decode(fsys fs.FS, name string) (*definitionFile, error) {
	data, err := fs.ReadFile(fsys, name)
	if err != nil {
		return nil, err
	}
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	decoder.KnownFields(true)

	var definition definitionFile
	if err := decoder.Decode(&definition); err != nil {
		if errors.Is(err, io.EOF) {
			return nil, errors.New("empty")
		}
		return nil, err
	}
	var more any
	if err := decoder.Decode(&more); !errors.Is(err, io.EOF) {
		return nil, errors.New("more than one document: one definition a file")
	}
	return &definition, nil
}

// validator gathers every fault, against what the game knows.
type validator struct {
	npcs          map[string]bool
	archetypes    map[string]bool
	places        map[string]bool
	itemTemplates map[string]string
	bagCapacity   int
	faults        []*definitionError
}

func newValidator(known Known) *validator {
	return &validator{
		npcs:          setOf(known.NPCs),
		archetypes:    setOf(known.Archetypes),
		places:        setOf(known.Places),
		itemTemplates: known.ItemTemplates,
		bagCapacity:   known.BagCapacity,
	}
}

func setOf(values []string) map[string]bool {
	set := make(map[string]bool, len(values))
	for _, value := range values {
		set[value] = true
	}
	return set
}

func (v *validator) refuse(file string, f fault, detail string) {
	v.faults = append(v.faults, &definitionError{File: file, Fault: f, Detail: detail})
}

// err is every fault joined, one a line, by file name then in the order found.
func (v *validator) err() error {
	slices.SortStableFunc(v.faults, func(a, b *definitionError) int { return cmp.Compare(a.File, b.File) })
	errs := make([]error, len(v.faults))
	for i, f := range v.faults {
		errs[i] = f
	}
	return errors.Join(errs...)
}

// checkFile is every fault one definition has on its own.
func (v *validator) checkFile(file string, d *definitionFile) {
	for _, required := range []struct{ field, value string }{
		{"id", d.ID}, {"name", d.Name}, {"description", d.Description}, {"giver", d.Giver},
	} {
		if strings.TrimSpace(required.value) == "" {
			v.refuse(file, faultMissing, required.field)
		}
	}
	if n := len(d.ID); n > maxQuestIDLength {
		v.refuse(file, faultIDTooLong, fmt.Sprintf("%d characters, at most %d", n, maxQuestIDLength))
	}
	if d.Giver != "" && !v.npcs[d.Giver] {
		v.refuse(file, faultUnknownNPC, fmt.Sprintf("giver %q", d.Giver))
	}
	if d.TurnIn != "" && !v.npcs[d.TurnIn] {
		v.refuse(file, faultUnknownNPC, fmt.Sprintf("turn_in %q", d.TurnIn))
	}
	v.checkLevelRange(file, d.Prerequisites)
	v.checkBoard(file, d)

	if len(d.Objectives) == 0 {
		v.refuse(file, faultNoObjective, "")
	}
	for i, objective := range d.Objectives {
		v.checkObjective(file, fmt.Sprintf("objective %d", i+1), objective)
	}

	v.checkQuestItems(file, d)
	v.checkRewards(file, d.Rewards)

	v.checkLine(file, "offer", d.QuestLines.Offer)
	v.checkLine(file, "turn_in", d.QuestLines.TurnIn)
	if d.QuestLines.InProgress.written {
		v.checkLine(file, "in_progress", d.QuestLines.InProgress)
	}
}

// checkLevelRange holds min_level and max_level to whole levels from 0, and
// max_level to no lower than min_level when both bound (FS-S7HGK §B R7, R8).
func (v *validator) checkLevelRange(file string, p prerequisitesFile) {
	if p.MinLevel < 0 {
		v.refuse(file, faultBadAmount, fmt.Sprintf("min_level %d", p.MinLevel))
	}
	if p.MaxLevel < 0 {
		v.refuse(file, faultBadAmount, fmt.Sprintf("max_level %d", p.MaxLevel))
	}
	if p.MaxLevel > 0 && p.MaxLevel < p.MinLevel {
		v.refuse(file, faultMaxBelowMin, fmt.Sprintf("max_level %d, min_level %d", p.MaxLevel, p.MinLevel))
	}
}

/**
* checkBoard holds a definition to the notice board's rules (FS-S7HGK §B R4,
* R6, R8): a board quest is turned in at the board, needs no quest done
* first, and has an in-progress line, which its row on the board's card shows;
* the board is no other quest's turn-in NPC; a poster is a known NPC other
* than the board, on a board quest only. A talk objective naming the board is
* refused with the objective.
**/
func (v *validator) checkBoard(file string, d *definitionFile) {
	isBoardQuest := d.Giver == noticeBoard
	switch turnIn := cmp.Or(d.TurnIn, d.Giver); {
	case isBoardQuest && turnIn != noticeBoard:
		v.refuse(file, faultBoardTurnIn, fmt.Sprintf("turn_in %q", turnIn))
	case !isBoardQuest && turnIn == noticeBoard:
		v.refuse(file, faultBoardTurnInOffBoard, fmt.Sprintf("giver %q", d.Giver))
	}
	if isBoardQuest {
		if len(d.Prerequisites.Quests) > 0 {
			v.refuse(file, faultBoardPrerequisite, quoted(d.Prerequisites.Quests))
		}
		if !d.QuestLines.InProgress.written {
			v.refuse(file, faultMissingQuestLine, "in_progress, which every board quest has")
		}
	}

	switch {
	case d.Poster == "":
	case d.Poster == noticeBoard:
		v.refuse(file, faultPosterIsBoard, "")
	case !v.npcs[d.Poster]:
		v.refuse(file, faultUnknownNPC, fmt.Sprintf("poster %q", d.Poster))
	}
	if d.Poster != "" && !isBoardQuest {
		v.refuse(file, faultPosterOffBoard, fmt.Sprintf("poster %q", d.Poster))
	}
	v.checkCadence(file, d, isBoardQuest)
	v.checkRarityAndSummary(file, d, isBoardQuest)
}

/**
* checkCadence holds a definition to the board's cadences and to what a
* withdrawal letter can carry (FS-S7HGK §Change X1, X5; ADR-0128 Decision 5):
* a cadence is daily or weekly, on a board quest only; a board quest gives no
* experience, which no letter carries, and no more reward items than a letter
* holds beside its gold.
**/
func (v *validator) checkCadence(file string, d *definitionFile, isBoardQuest bool) {
	switch Cadence(d.Cadence) {
	case "":
	case CadenceDaily, CadenceWeekly:
		if !isBoardQuest {
			v.refuse(file, faultCadenceOffBoard, fmt.Sprintf("cadence %q", d.Cadence))
		}
	default:
		v.refuse(file, faultBadCadence, fmt.Sprintf("cadence %q", d.Cadence))
	}
	if !isBoardQuest {
		return
	}
	if d.Rewards.Experience > 0 {
		v.refuse(file, faultBoardExperience, fmt.Sprintf("experience %d", d.Rewards.Experience))
	}
	if n := len(d.Rewards.Items); n > maxBoardRewardItems {
		v.refuse(file, faultBoardTooManyRewardItems, fmt.Sprintf("%d reward items, a letter holds %d beside its gold", n, maxBoardRewardItems))
	}
}

/**
* checkRarityAndSummary holds a definition to what its notice shows (FS-S7HGK
* §Change W1–W3): a board quest has a rarity, one of the five, and a summary,
* one line of at most 60 characters; any other quest has neither.
**/
func (v *validator) checkRarityAndSummary(file string, d *definitionFile, isBoardQuest bool) {
	switch {
	case d.Rarity == "":
		if isBoardQuest {
			v.refuse(file, faultMissing, "rarity, which every board quest has")
		}
	case !slices.Contains(rarities[:], Rarity(d.Rarity)):
		v.refuse(file, faultBadRarity, fmt.Sprintf("rarity %q", d.Rarity))
	case !isBoardQuest:
		v.refuse(file, faultRarityOffBoard, fmt.Sprintf("rarity %q", d.Rarity))
	}

	switch {
	case !isBoardQuest:
		if d.Summary != "" {
			v.refuse(file, faultSummaryOffBoard, fmt.Sprintf("summary %q", d.Summary))
		}
	case strings.TrimSpace(d.Summary) == "":
		v.refuse(file, faultMissing, "summary, which every board quest has")
	default:
		if n := utf8.RuneCountInString(d.Summary); n > maxSummaryLength {
			v.refuse(file, faultSummaryTooLong, fmt.Sprintf("%d characters, at most %d", n, maxSummaryLength))
		}
		if strings.ContainsAny(d.Summary, "\n\r") {
			v.refuse(file, faultSummaryLineBreak, "")
		}
	}
}

// quoted is each value quoted, comma-separated.
func quoted(values []string) string {
	out := make([]string, len(values))
	for i, value := range values {
		out[i] = strconv.Quote(value)
	}
	return strings.Join(out, ", ")
}

/**
* checkLine holds a required quest line to having words (R2, R6): missing
* when it is not written, is one blank passage or has no pages; a blank page
* among several is refused by its number.
**/
func (v *validator) checkLine(file, at string, line pagesFile) {
	if len(line.pages) == 0 || len(line.pages) == 1 && strings.TrimSpace(line.pages[0]) == "" {
		v.refuse(file, faultMissingQuestLine, at)
		return
	}
	for i, page := range line.pages {
		if strings.TrimSpace(page) == "" {
			v.refuse(file, faultBlankPage, fmt.Sprintf("%s page %d", at, i+1))
		}
	}
}

func (v *validator) checkObjective(file, at string, o objectiveFile) {
	attributes, known := factAttributes[facts.Kind(o.Kind)]
	if !known {
		v.refuse(file, faultUnknownFactKind, fmt.Sprintf("%s kind %q", at, o.Kind))
	}
	for _, attribute := range slices.Sorted(maps.Keys(o.Filter)) {
		value := o.Filter[attribute]
		switch {
		case !known:
			// the kind is refused already; its attributes cannot be judged
		case !slices.Contains(attributes, attribute):
			v.refuse(file, faultUnknownAttribute, fmt.Sprintf("%s filter %q on %s", at, attribute, o.Kind))
		case attribute == facts.AttrMonster && !v.archetypes[value]:
			v.refuse(file, faultUnknownArchetype, fmt.Sprintf("%s filter monster %q", at, value))
		case attribute == facts.AttrPlace && !v.places[value]:
			v.refuse(file, faultUnknownPlace, fmt.Sprintf("%s filter place %q", at, value))
		case attribute == facts.AttrNPC && !v.npcs[value]:
			v.refuse(file, faultUnknownNPC, fmt.Sprintf("%s filter npc %q", at, value))
		case attribute == facts.AttrFloor && !isFloor(value):
			v.refuse(file, faultBadFloor, fmt.Sprintf("%s filter floor %q", at, value))
		case slices.Contains(flagAttributes, attribute) && value != "true" && value != "false":
			v.refuse(file, faultBadFlag, fmt.Sprintf("%s filter %s %q", at, attribute, value))
		}
	}
	if o.Count < 1 {
		v.refuse(file, faultCountBelowOne, fmt.Sprintf("%s count %d", at, o.Count))
	}
	if o.Collects == "" && strings.TrimSpace(o.Label) == "" {
		v.refuse(file, faultMissing, at+" label")
	}
	if strings.TrimSpace(o.Note) == "" {
		v.refuse(file, faultMissing, at+" note")
	}
	v.checkObjectiveLine(file, at, o)
}

// isFloor is whether value names a floor as a fact writes it: a whole number
// from 1, in decimal with no sign, space or leading zero, so the filter's
// plain equality can match it (FS-VHYYH §B R11).
func isFloor(value string) bool {
	n, err := strconv.Atoi(value)
	return err == nil && n >= 1 && strconv.Itoa(n) == value
}

// checkObjectiveLine holds a talk objective to its NPC and what that NPC says
// about the quest (R55), and refuses a line on any other kind.
func (v *validator) checkObjectiveLine(file, at string, o objectiveFile) {
	switch facts.Kind(o.Kind) {
	case facts.KindNPCTalked:
		if npc, named := o.Filter[facts.AttrNPC]; !named {
			v.refuse(file, faultTalkNamesNoNPC, at)
		} else if npc == noticeBoard {
			// the board listens to no one: its card never raises a quest (FS-S7HGK §B R8, §D R20)
			v.refuse(file, faultTalkToBoard, at)
		}
		v.checkLine(file, at+" line", o.Line)
	default:
		if _, known := factAttributes[facts.Kind(o.Kind)]; known && o.Line.written {
			v.refuse(file, faultLineOffTalk, fmt.Sprintf("%s line on %s", at, o.Kind))
		}
	}
}

/**
* checkQuestItems holds a definition's quest items to FS-JSMBB §A R1–R4: each
* item whole and its icon in the set, ids unique; each objective's delivers or
* collects naming one of them on the kind it belongs to, a collecting
* objective with its chance and source line and no label, and every item named
* by exactly one objective.
**/
func (v *validator) checkQuestItems(file string, d *definitionFile) {
	ids := map[string]bool{}
	for i, item := range d.QuestItems {
		at := fmt.Sprintf("quest item %d", i+1)
		for _, required := range []struct{ field, value string }{
			{"id", item.ID}, {"name", item.Name}, {"description", item.Description},
		} {
			if strings.TrimSpace(required.value) == "" {
				v.refuse(file, faultMissing, at+" "+required.field)
			}
		}
		if !slices.Contains(questItemIcons[:], item.Icon) {
			v.refuse(file, faultUnknownQuestItemIcon, fmt.Sprintf("%s icon %q", at, item.Icon))
		}
		if item.ID == "" {
			continue
		}
		if ids[item.ID] {
			v.refuse(file, faultDuplicateID, fmt.Sprintf("quest item %q twice", item.ID))
		}
		ids[item.ID] = true
	}

	namedBy := map[string][]int{}
	for i, o := range d.Objectives {
		at := fmt.Sprintf("objective %d", i+1)
		_, kindKnown := factAttributes[facts.Kind(o.Kind)]
		for _, ref := range []struct {
			field, item string
			kind        facts.Kind
		}{
			{"delivers", o.Delivers, facts.KindNPCTalked},
			{"collects", o.Collects, facts.KindMonsterKilled},
		} {
			if ref.item == "" {
				continue
			}
			if !ids[ref.item] {
				v.refuse(file, faultUnknownQuestItem, fmt.Sprintf("%s %s %q", at, ref.field, ref.item))
			} else if by := namedBy[ref.item]; len(by) == 0 || by[len(by)-1] != i+1 {
				// one objective delivering and collecting the same item names it once
				namedBy[ref.item] = append(namedBy[ref.item], i+1)
			}
			if kindKnown && facts.Kind(o.Kind) != ref.kind {
				v.refuse(file, faultQuestItemOnWrongKind, fmt.Sprintf("%s %s on %s", at, ref.field, o.Kind))
			}
		}
		// collects on the wrong kind is refused once above, not again for its chance, source and label
		if o.Collects == "" || !kindKnown || facts.Kind(o.Kind) == facts.KindMonsterKilled {
			v.checkCollecting(file, at, o)
		}
	}

	for _, item := range d.QuestItems {
		if item.ID == "" || !ids[item.ID] {
			continue
		}
		switch by := namedBy[item.ID]; {
		case len(by) == 0:
			v.refuse(file, faultQuestItemUnnamed, fmt.Sprintf("%q", item.ID))
		case len(by) > 1:
			v.refuse(file, faultQuestItemNamedTwice, fmt.Sprintf("%q by objectives %s", item.ID, joinNumbers(by)))
		}
		delete(ids, item.ID) // a duplicate id is refused once, above
	}
}

/**
* checkCollecting holds what only a collecting objective writes (FS-JSMBB §A
* R2, R3): its collect chance, in (0, 1], and its source line, and no label;
* an objective that collects nothing writes neither a chance nor a source.
**/
func (v *validator) checkCollecting(file, at string, o objectiveFile) {
	if o.Collects == "" {
		if o.Chance != nil {
			v.refuse(file, faultChanceOffCollect, at)
		}
		if o.Source != "" {
			v.refuse(file, faultSourceOffCollect, at)
		}
		return
	}
	switch {
	case o.Chance == nil:
		v.refuse(file, faultMissing, at+" chance")
	case !(*o.Chance > 0 && *o.Chance <= 1): // NaN too
		v.refuse(file, faultBadAmount, fmt.Sprintf("%s chance %v", at, *o.Chance))
	}
	if o.Label != "" {
		v.refuse(file, faultLabelOnCollect, at)
	}
	if strings.TrimSpace(o.Source) == "" {
		v.refuse(file, faultMissing, at+" source")
	}
}

// joinNumbers is 1 and 3, or 1, 2 and 4.
func joinNumbers(numbers []int) string {
	words := make([]string, len(numbers))
	for i, n := range numbers {
		words[i] = strconv.Itoa(n)
	}
	if len(words) == 1 {
		return words[0]
	}
	return strings.Join(words[:len(words)-1], ", ") + " and " + words[len(words)-1]
}

func (v *validator) checkRewards(file string, r rewardsFile) {
	if r.Gold < 0 {
		v.refuse(file, faultBadAmount, fmt.Sprintf("gold %d", r.Gold))
	}
	if r.Experience < 0 {
		v.refuse(file, faultBadAmount, fmt.Sprintf("experience %d", r.Experience))
	}
	slots := 0
	for i, item := range r.Items {
		if _, known := v.itemTemplates[item.Template]; !known {
			v.refuse(file, faultUnknownItemTemplate, fmt.Sprintf("item %d template %q", i+1, item.Template))
		}
		if item.Quantity < 1 {
			v.refuse(file, faultBadAmount, fmt.Sprintf("item %d quantity %d", i+1, item.Quantity))
		}
		slots += max(item.Quantity, 0)
	}
	if slots > v.bagCapacity {
		v.refuse(file, faultTooManyItemSlots, fmt.Sprintf("%d item slots, a bag holds %d", slots, v.bagCapacity))
	}
}

/**
* checkAcrossFiles refuses a duplicate id (the later file, by name), a
* prerequisite naming no quest, a board quest named as a prerequisite
* (FS-S7HGK §B R8: a retaken board quest would hold its dependant back again)
* and a prerequisite cycle, and returns the definitions read, each id once.
**/
func (v *validator) checkAcrossFiles(read []readFile) []Definition {
	fileOf := map[string]string{}
	boardQuests := map[string]bool{}
	var definitions []Definition
	for _, r := range read {
		if r.definition.ID == "" {
			continue
		}
		if first, dup := fileOf[r.definition.ID]; dup {
			v.refuse(r.name, faultDuplicateID, fmt.Sprintf("%q, also in %s", r.definition.ID, first))
			continue
		}
		fileOf[r.definition.ID] = r.name
		d := definitionOf(r.definition, v.itemTemplates)
		boardQuests[d.ID] = d.IsBoardQuest()
		definitions = append(definitions, d)
	}

	for _, d := range definitions {
		for _, prerequisite := range d.Prerequisites.Quests {
			_, known := fileOf[prerequisite]
			switch {
			case !known:
				v.refuse(fileOf[d.ID], faultUnknownPrerequisite, fmt.Sprintf("%q", prerequisite))
			case boardQuests[prerequisite] && !d.IsBoardQuest():
				// a board quest's own prerequisites are refused already
				v.refuse(fileOf[d.ID], faultBoardAsPrerequisite, fmt.Sprintf("%q", prerequisite))
			}
		}
	}
	v.checkCycles(definitions, fileOf)
	return definitions
}

/**
* checkCycles refuses every prerequisite cycle once, on the file of the quest
* the walk entered it by, naming the quests round it. A depth-first walk in id
* order, so the report is the same on every start.
**/
func (v *validator) checkCycles(definitions []Definition, fileOf map[string]string) {
	requires := map[string][]string{}
	for _, d := range definitions {
		requires[d.ID] = d.Prerequisites.Quests
	}

	const (
		unseen = iota
		onPath
		finished
	)
	state := map[string]int{}
	var walk []string
	var visit func(id string)
	visit = func(id string) {
		state[id] = onPath
		walk = append(walk, id)
		for _, next := range requires[id] {
			switch state[next] {
			case unseen:
				if _, known := requires[next]; known {
					visit(next)
				}
			case onPath:
				round := append(slices.Clone(walk[slices.Index(walk, next):]), next)
				v.refuse(fileOf[next], faultPrerequisiteCycle, strings.Join(round, " → "))
			}
		}
		walk = walk[:len(walk)-1]
		state[id] = finished
	}
	for _, id := range slices.Sorted(maps.Keys(requires)) {
		if state[id] == unseen {
			visit(id)
		}
	}
}

// cadenceOf is the cadence a file gives its quest: as written on a board
// quest, daily when it names none (FS-S7HGK §Change X1); none on any other
// quest.
func cadenceOf(f *definitionFile) Cadence {
	if f.Giver != noticeBoard {
		return ""
	}
	return cmp.Or(Cadence(f.Cadence), CadenceDaily)
}

// definitionOf is the domain's definition of a file's: the turn-in NPC the
// giver when unnamed, a filter never nil, each item its template's name, and a
// collecting objective labelled with its quest item's name (FS-JSMBB §A R3).
func definitionOf(f *definitionFile, itemTemplates map[string]string) Definition {
	d := Definition{
		ID:          f.ID,
		Name:        f.Name,
		Description: f.Description,
		Giver:       f.Giver,
		TurnIn:      cmp.Or(f.TurnIn, f.Giver),
		Poster:      f.Poster,
		Cadence:     cadenceOf(f),
		Rarity:      Rarity(f.Rarity),
		Summary:     f.Summary,
		Prerequisites: Prerequisites{
			Quests:   f.Prerequisites.Quests,
			MinLevel: f.Prerequisites.MinLevel,
			MaxLevel: f.Prerequisites.MaxLevel,
		},
		InOrder: f.InOrder,
		Rewards: Rewards{Gold: f.Rewards.Gold, Experience: f.Rewards.Experience},
		Lines: QuestLines{
			Offer:      f.QuestLines.Offer.pages,
			TurnIn:     f.QuestLines.TurnIn.pages,
			InProgress: f.QuestLines.InProgress.pages,
		},
	}
	itemNames := map[string]string{}
	for _, item := range f.QuestItems {
		d.QuestItems = append(d.QuestItems, QuestItem(item))
		itemNames[item.ID] = cmp.Or(itemNames[item.ID], item.Name)
	}
	for _, o := range f.Objectives {
		filter := maps.Clone(o.Filter)
		if filter == nil {
			filter = map[string]string{}
		}
		objective := Objective{Kind: facts.Kind(o.Kind), Filter: filter, Count: o.Count, Label: o.Label, Line: o.Line.pages, Note: o.Note, Delivers: o.Delivers, Collects: o.Collects, Source: o.Source}
		if o.Collects != "" {
			objective.Label = itemNames[o.Collects]
			if o.Chance != nil {
				objective.Chance = *o.Chance
			}
		}
		d.Objectives = append(d.Objectives, objective)
	}
	for _, item := range f.Rewards.Items {
		d.Rewards.Items = append(d.Rewards.Items, ItemReward{TemplateID: item.Template, Name: itemTemplates[item.Template], Quantity: item.Quantity})
	}
	return d
}
