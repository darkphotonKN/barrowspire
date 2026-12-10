package quest

import (
	"bufio"
	"errors"
	"fmt"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §B R18, story 34; ADR-0121 Consequences, ADR-0122 Decision 3.
// I-VHYYH-1.

// questDir is the quest package's directory, relative to game-service's root.
const questDir = "internal/quest"

// allowedImporters are the only packages, by directory relative to
// game-service's root, that may import the quest package: the startup wiring,
// which builds the module and subscribes it to the fact outlet. The quest
// package's own tree is the module itself and always may.
var allowedImporters = []string{
	"config",
}

// Nothing in game-service imports the quest package except the startup wiring:
// gameplay reaches quests only through the fact outlet.
func TestPackage_OnlyStartupWiringImportsQuest(t *testing.T) {
	root, err := filepath.Abs(filepath.Join("..", ".."))
	require.NoError(t, err)
	module, err := modulePath(filepath.Join(root, "go.mod"))
	require.NoError(t, err)

	forbidden, scanned, err := forbiddenQuestImports(root, module)
	require.NoError(t, err)

	assert.Greater(t, scanned, 100, "the walk should cover game-service's sources")
	assert.Empty(t, forbidden, "only %v may import %s/%s", allowedImporters, module, questDir)
}

// The check reports a forbidden import, in a source or a test file, and
// passes the startup wiring and the quest package's own tree.
func TestForbiddenQuestImports_ReportsEveryPackageButTheWiring(t *testing.T) {
	const module = "example.com/game-service"
	root := t.TempDir()
	writeSource(t, root, "go.mod", "module "+module+"\n")
	writeSource(t, root, "internal/game/session.go", "package game\n\nimport _ \""+module+"/internal/quest\"\n")
	writeSource(t, root, "internal/gameserver/hub_test.go", "package gameserver\n\nimport (\n\t\"fmt\"\n\tq \""+module+"/internal/quest/tracker\"\n)\n")
	writeSource(t, root, "internal/facts/outlet.go", "package facts\n\nimport \"sync\"\n")
	writeSource(t, root, "config/routes.go", "package config\n\nimport \""+module+"/internal/quest\"\n")
	writeSource(t, root, "internal/quest/tracker/tracker.go", "package tracker\n\nimport \""+module+"/internal/quest\"\n")
	writeSource(t, root, "internal/game/testdata/fixture.go", "package fixture\n\nimport \""+module+"/internal/quest\"\n")

	forbidden, scanned, err := forbiddenQuestImports(root, module)
	require.NoError(t, err)

	assert.Equal(t, 5, scanned, "testdata is not scanned")
	assert.Equal(t, []string{
		"internal/game/session.go imports " + module + "/internal/quest",
		"internal/gameserver/hub_test.go imports " + module + "/internal/quest/tracker",
	}, forbidden)
}

func writeSource(t *testing.T, root, name, content string) {
	t.Helper()
	path := filepath.Join(root, filepath.FromSlash(name))
	require.NoError(t, os.MkdirAll(filepath.Dir(path), 0o755))
	require.NoError(t, os.WriteFile(path, []byte(content), 0o644))
}

// forbiddenQuestImports walks every Go file under root, tests included, and
// names each import of the quest package, or of a package inside it, made
// from outside the allowed importers and the quest tree. scanned is how many
// files it read.
func forbiddenQuestImports(root, module string) (forbidden []string, scanned int, err error) {
	questPath := module + "/" + questDir
	fset := token.NewFileSet()

	err = filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			if path != root && skippedDir(entry.Name()) {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") {
			return nil
		}

		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		scanned++
		if mayImportQuest(filepath.ToSlash(filepath.Dir(rel))) {
			return nil
		}

		file, err := parser.ParseFile(fset, path, nil, parser.ImportsOnly)
		if err != nil {
			return fmt.Errorf("parse %s: %w", rel, err)
		}
		for _, imp := range file.Imports {
			imported, _ := strconv.Unquote(imp.Path.Value)
			if imported == questPath || strings.HasPrefix(imported, questPath+"/") {
				forbidden = append(forbidden, rel+" imports "+imported)
			}
		}
		return nil
	})
	return forbidden, scanned, err
}

// skippedDir is a directory the go tool ignores, or one holding no
// game-service source.
func skippedDir(name string) bool {
	return name == "testdata" || name == "vendor" || name == "node_modules" ||
		strings.HasPrefix(name, ".") || strings.HasPrefix(name, "_")
}

func mayImportQuest(dir string) bool {
	return dir == questDir || strings.HasPrefix(dir, questDir+"/") || slices.Contains(allowedImporters, dir)
}

// modulePath is the module path go.mod declares.
func modulePath(goMod string) (string, error) {
	file, err := os.Open(goMod)
	if err != nil {
		return "", err
	}
	defer file.Close()

	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		if module, found := strings.CutPrefix(strings.TrimSpace(scanner.Text()), "module "); found {
			return strings.TrimSpace(module), nil
		}
	}
	if err := scanner.Err(); err != nil {
		return "", err
	}
	return "", errors.New(goMod + " declares no module")
}
