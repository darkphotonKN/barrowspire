package items

import (
	"testing"

	"github.com/google/uuid"
)

// Opt-in. FS-P9G8R §Change: Potion sizes S1-S6: migration 034 gives
// consumables a heal percent, makes the seed-dev Lesser and Greater templates
// the 10 % and 30 % sizes, adds Superior (50 %) and Grand (70 %) with fixed
// ids, and rewrites every Lesser and Greater instance to its size (Normal,
// the template's name, item level 1, healing equal to the percent). A second
// up changes nothing; the down removes Superior and Grand with their
// instances and drops the column. The whole chain runs in a scratch schema
// inside one rolled-back transaction, so the shared test schema is not
// touched.
func TestMigration000034_PotionSizes(t *testing.T) {
	ctx, db := catalogueDB(t)
	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, `CREATE SCHEMA items_mig34_test; SET LOCAL search_path TO items_mig34_test, public`); err != nil {
		t.Fatal(err)
	}
	runMigrations(t, ctx, tx, migrationFiles(t, "up", 1, 33))

	// The seed-dev catalogue's two potions as seed-dev.sh made them before
	// this change: flat heals 10 and 25.
	seedPotion := func(name string, healing, stack int) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := tx.GetContext(ctx, &id, `
			WITH c AS (
			  INSERT INTO consumables (rarity_id, healing_amount, mana_amount, buff_duration, max_stack_size, description)
			  VALUES ('f8700000-0000-0000-0000-000000000001', $2, 0, 0, $3, 'A vial.') RETURNING id
			)
			INSERT INTO item_templates (item_name, rarity_id, item_type, item_id, icon_url, required_level, min_item_level)
			SELECT $1, 'f8700000-0000-0000-0000-000000000001', 'consumable', c.id, '/icons/consumable/x.png', 1, 1 FROM c
			RETURNING id`, name, healing, stack); err != nil {
			t.Fatalf("seed %s: %v", name, err)
		}
		return id
	}
	lesser := seedPotion("Lesser Heal Potion", 10, 20)
	greater := seedPotion("Greater Heal Potion", 25, 10)

	// A Rare Greater potion rolled before the change: its own name, item
	// level 5, healing 31, no required level of its own.
	rareGreater := uuid.New()
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO item_instances (id, template_id, owner_member_id, source, item_type, name, rarity_id,
		                            healing_amount, item_level, status, location)
		VALUES ($1, $2, $3, 'extracted', 'consumable', 'Bubbling Greater Heal Potion',
		        'f8700000-0000-0000-0000-000000000003', 31, 5, 'AVAILABLE', 'STASH')`,
		rareGreater, greater, uuid.New()); err != nil {
		t.Fatalf("seed a rare greater instance: %v", err)
	}

	runMigrations(t, ctx, tx, migrationFiles(t, "up", 34, 34))

	type sizeRow struct {
		ID            uuid.UUID `db:"id"`
		ItemID        uuid.UUID `db:"item_id"`
		Rarity        string    `db:"rarity_code"`
		RequiredLevel int       `db:"required_level"`
		MinItemLevel  int       `db:"min_item_level"`
		HealPercent   int       `db:"heal_percent"`
		Healing       int       `db:"healing_amount"`
		Stack         int       `db:"max_stack_size"`
	}
	readSize := func(name string) []sizeRow {
		t.Helper()
		var rows []sizeRow
		if err := tx.SelectContext(ctx, &rows, `
			SELECT t.id, t.item_id, r.rarity_code, t.required_level, t.min_item_level,
			       c.heal_percent, c.healing_amount, c.max_stack_size
			  FROM item_templates t
			  JOIN item_rarities r ON r.id = t.rarity_id
			  JOIN consumables c ON t.item_type = 'consumable' AND c.id = t.item_id
			 WHERE t.item_name = $1`, name); err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		return rows
	}

	superiorID := uuid.MustParse("aa900000-0000-0000-0000-000000000003")
	grandID := uuid.MustParse("aa900000-0000-0000-0000-000000000004")
	wantSizes := []struct {
		name string
		want sizeRow
	}{
		{"Lesser Heal Potion", sizeRow{ID: lesser, Rarity: "normal", RequiredLevel: 1, MinItemLevel: 1, HealPercent: 10, Healing: 10, Stack: 20}},
		{"Greater Heal Potion", sizeRow{ID: greater, Rarity: "normal", RequiredLevel: 1, MinItemLevel: 1, HealPercent: 30, Healing: 30, Stack: 10}},
		{"Superior Heal Potion", sizeRow{ID: superiorID, ItemID: uuid.MustParse("9a000000-0000-0000-0000-000000000003"), Rarity: "normal", RequiredLevel: 1, MinItemLevel: 1, HealPercent: 50, Healing: 50, Stack: 5}},
		{"Grand Heal Potion", sizeRow{ID: grandID, ItemID: uuid.MustParse("9a000000-0000-0000-0000-000000000004"), Rarity: "normal", RequiredLevel: 1, MinItemLevel: 1, HealPercent: 70, Healing: 70, Stack: 3}},
	}
	checkSizes := func(when string) {
		t.Helper()
		for _, s := range wantSizes {
			rows := readSize(s.name)
			if len(rows) != 1 {
				t.Errorf("%s: %d %s templates, want 1", when, len(rows), s.name)
				continue
			}
			got, want := rows[0], s.want
			if want.ItemID == uuid.Nil {
				want.ItemID = got.ItemID
			}
			if got != want {
				t.Errorf("%s: %s = %+v, want %+v", when, s.name, got, want)
			}
		}
		for _, name := range []string{"Antidote", "Restoring Draught"} {
			if rows := readSize(name); len(rows) != 1 || rows[0].HealPercent != 0 {
				t.Errorf("%s: %s = %+v, want one template at heal percent 0", when, name, rows)
			}
		}
	}

	type instanceRow struct {
		Name          string `db:"name"`
		Rarity        string `db:"rarity_code"`
		ItemLevel     int    `db:"item_level"`
		RequiredLevel *int   `db:"required_level"`
		Healing       int    `db:"healing_amount"`
		CTID          string `db:"ctid"`
	}
	readInstance := func() instanceRow {
		t.Helper()
		var row instanceRow
		if err := tx.GetContext(ctx, &row, `
			SELECT i.name, r.rarity_code, i.item_level, i.required_level, i.healing_amount, i.ctid::text AS ctid
			  FROM item_instances i JOIN item_rarities r ON r.id = i.rarity_id
			 WHERE i.id = $1`, rareGreater); err != nil {
			t.Fatalf("read the greater instance: %v", err)
		}
		return row
	}
	checkInstance := func(when string) instanceRow {
		t.Helper()
		got := readInstance()
		if got.Name != "Greater Heal Potion" || got.Rarity != "normal" || got.ItemLevel != 1 ||
			got.RequiredLevel == nil || *got.RequiredLevel != 1 || got.Healing != 30 {
			t.Errorf("%s: greater instance = %+v (req %v), want Greater Heal Potion, normal, ilvl 1, req 1, healing 30",
				when, got, got.RequiredLevel)
		}
		return got
	}

	checkSizes("after up")
	first := checkInstance("after up")

	// Idempotent by name and id: a second up adds no row and rewrites none.
	var templates int
	if err := tx.GetContext(ctx, &templates, `SELECT COUNT(*) FROM item_templates`); err != nil {
		t.Fatal(err)
	}
	runMigrations(t, ctx, tx, migrationFiles(t, "up", 34, 34))
	checkSizes("after a second up")
	// Every UPDATE writes a new row version, even inside one transaction, so
	// an unchanged ctid means the instance was not rewritten.
	if again := checkInstance("after a second up"); again.CTID != first.CTID {
		t.Errorf("a second up rewrote the instance (ctid %s, was %s)", again.CTID, first.CTID)
	}
	var templatesAgain int
	if err := tx.GetContext(ctx, &templatesAgain, `SELECT COUNT(*) FROM item_templates`); err != nil {
		t.Fatal(err)
	}
	if templatesAgain != templates {
		t.Errorf("a second up left %d templates, was %d", templatesAgain, templates)
	}

	// The down takes Superior and Grand with their instances, keeps Lesser
	// and Greater, and drops the column.
	grandInstance := uuid.New()
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO item_instances (id, template_id, owner_member_id, source, item_type, name, status, location)
		VALUES ($1, $2, $3, 'extracted', 'consumable', 'Grand Heal Potion', 'AVAILABLE', 'STASH')`,
		grandInstance, grandID, uuid.New()); err != nil {
		t.Fatalf("seed a grand instance: %v", err)
	}

	runMigrations(t, ctx, tx, migrationFiles(t, "down", 34, 34))

	var left int
	if err := tx.GetContext(ctx, &left, `SELECT COUNT(*) FROM item_templates WHERE id IN ($1, $2)`, superiorID, grandID); err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Errorf("down left %d of Superior and Grand", left)
	}
	if err := tx.GetContext(ctx, &left, `SELECT COUNT(*) FROM item_instances WHERE id = $1`, grandInstance); err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Errorf("down left the grand instance")
	}
	if err := tx.GetContext(ctx, &left, `SELECT COUNT(*) FROM consumables WHERE id NOT IN (SELECT item_id FROM item_templates WHERE item_type = 'consumable')`); err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Errorf("down left %d consumable rows with no template", left)
	}
	if err := tx.GetContext(ctx, &left, `
		SELECT COUNT(*) FROM information_schema.columns
		 WHERE table_schema = 'items_mig34_test' AND table_name = 'consumables' AND column_name = 'heal_percent'`); err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Errorf("down kept consumables.heal_percent")
	}
	if err := tx.GetContext(ctx, &left, `SELECT COUNT(*) FROM item_templates WHERE id IN ($1, $2)`, lesser, greater); err != nil {
		t.Fatal(err)
	}
	if left != 2 {
		t.Errorf("down left %d of Lesser and Greater, want both", left)
	}

	runMigrations(t, ctx, tx, migrationFiles(t, "up", 34, 34))
	checkSizes("up after down")
}
