import { afterEach, describe, expect, it, vi } from "vitest";

// The presses and the catalogue read are under test, not the drawing: a Phaser stand-in with
// the scene base class.
vi.mock("phaser", () => {
  class Scene {
    constructor(_config: unknown) {}
  }
  const phaser = { Scene };
  return { ...phaser, default: phaser };
});

const { CharacterCreationScene } = await import("./CharacterCreationScene");
const { useGameStore } = await import("@/stores/gameStore");
const { ApiError } = await import("@/utils/apiError");
const { CreatorDraft } = await import("@/ui/creatorDraft");
const { classDefaults } = await import("@/data/classDefaults");
const { apiClient } = await import("@/utils/api");

type Draft = InstanceType<typeof CreatorDraft>;

/** The parts of the scene the confirm press reads and writes. */
interface ConfirmScene {
  draft: Draft;
  refusalText?: { setText(text: string): unknown };
  sys: { settings: { active: boolean } };
  scene: { start(key: string): unknown };
  handleConfirmCreation(): Promise<void>;
  handleBack(): void;
}

/** The catalogue as the gateway answers it: only what the confirm reads matters here. */
const RACES = ["human", "orc"].map((id) => ({
  id,
  name: id,
  lore: "",
  bonus: { strength: 0, agility: 0, intelligence: 0, vitality: 0 },
  hairstyles: 3,
  hairColours: 4,
  skinShades: 3,
}));

/**
 * The scene on step 2 with `name` typed, the catalogue read unless `catalogue` says otherwise. The
 * name is one no race list rolls, so typing it always takes (an unchanged name is not a typed one).
 */
function creationScene(name: string, catalogue: "ready" | "failed" = "ready") {
  const scene = new CharacterCreationScene() as unknown as ConfirmScene;
  const refusal = { setText: vi.fn() };
  const start = vi.fn();
  scene.draft = new CreatorDraft();
  if (catalogue === "ready") scene.draft.catalogueRead(RACES);
  else scene.draft.catalogueFailed();
  scene.draft.next();
  scene.draft.typeName(name);
  scene.refusalText = refusal;
  scene.sys = { settings: { active: true } };
  scene.scene = { start };
  return { scene, refusal, start };
}

function stubCreate(impl: () => Promise<unknown>) {
  const createCharacter = vi.fn(impl);
  vi.spyOn(useGameStore, "getState").mockReturnValue({
    ...useGameStore.getState(),
    createCharacter,
  } as ReturnType<typeof useGameStore.getState>);
  return createCharacter;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CharacterCreationScene confirm (FS-KCQ06 §Requirements 18, FS-KHVYR R30)", () => {
  it.each([
    ["a space", "Dark Knight"],
    ["a tab", "Dark\tKnight"],
    ["an ideographic space", "Dark　Knight"],
    ["a newline", "Dark\nKnight"],
    ["a no-break space", "Dark Knight"],
  ])("should refuse a name with %s before sending", async (_label, name) => {
    const createCharacter = stubCreate(() => Promise.resolve({}));
    const { scene, refusal, start } = creationScene(name);

    await scene.handleConfirmCreation();

    expect(createCharacter).not.toHaveBeenCalled();
    expect(refusal.setText).toHaveBeenLastCalledWith(
      "A hero's name is one word.",
    );
    expect(start).not.toHaveBeenCalled();
  });

  it("should send the class, the name, the race, the gender and the picks, and go to the menu", async () => {
    const createCharacter = stubCreate(() => Promise.resolve({}));
    const { scene, start } = creationScene("Hrothgar");
    scene.draft.pickRace("orc");

    await scene.handleConfirmCreation();

    expect(createCharacter).toHaveBeenCalledWith("Hrothgar", "warrior", {
      race: "orc",
      gender: "male",
      appearance: classDefaults("warrior").appearance,
    });
    expect(start).toHaveBeenCalledWith("MainMenuScene");
  });

  it("should show the creator's own line for a refused hero and stay on step 2", async () => {
    stubCreate(() =>
      Promise.reject(
        new ApiError({
          status: 400,
          code: "VALIDATION_FAILED",
          detail: "invalid input",
          errors: [],
        }),
      ),
    );
    const { scene, refusal, start } = creationScene("Hrothgar");

    await scene.handleConfirmCreation();

    expect(refusal.setText).toHaveBeenLastCalledWith("The ledger will not take this hero.");
    expect(scene.draft.step).toBe("race");
    expect(start).not.toHaveBeenCalled();
  });

  it("should send nothing when the catalogue could not be read", async () => {
    const createCharacter = stubCreate(() => Promise.resolve({}));
    const { scene, start } = creationScene("Hrothgar", "failed");

    await scene.handleConfirmCreation();

    expect(createCharacter).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("should hold BACK while the hero is on its way, so a refusal lands on step 2", async () => {
    let refuse: (err: unknown) => void = () => {};
    stubCreate(() => new Promise((_ok, no) => (refuse = no)));
    const { scene, refusal } = creationScene("Hrothgar");

    const sent = scene.handleConfirmCreation();
    scene.handleBack();
    refuse(new Error("ledger down"));
    await sent;

    expect(scene.draft.step).toBe("race");
    expect(refusal.setText).toHaveBeenLastCalledWith(
      "The barrow's ledger is out of reach. Try again shortly.",
    );
    scene.handleBack();
    expect(scene.draft.step).toBe("class");
  });
});

/** The parts of the scene the catalogue read draws on. */
interface CatalogueScene {
  draft: Draft;
  catalogueText: { setText: ReturnType<typeof vi.fn> };
  retryButton: { setVisible: ReturnType<typeof vi.fn> };
  confirmButton: { setDisabled: ReturnType<typeof vi.fn> };
  sys: { settings: { active: boolean } };
  readCatalogue(): Promise<void>;
  retryCatalogue(): Promise<void>;
}

/** The scene on step 2 with the catalogue still on its way, its read answered by `listRaces`. */
function catalogueScene(listRaces: () => Promise<unknown>) {
  const read = vi.spyOn(apiClient, "listRaces").mockImplementation(
    listRaces as typeof apiClient.listRaces,
  );
  const scene = new CharacterCreationScene() as unknown as CatalogueScene;
  scene.draft = new CreatorDraft();
  scene.draft.next();
  scene.catalogueText = { setText: vi.fn() };
  scene.retryButton = { setVisible: vi.fn() };
  scene.confirmButton = { setDisabled: vi.fn() };
  scene.sys = { settings: { active: true } };
  return { scene, read };
}

describe("CharacterCreationScene race catalogue (FS-KHVYR R28, Edge States)", () => {
  it("should show the ledger out of reach with RETRY, and CONFIRM disabled, when the read fails", async () => {
    const { scene } = catalogueScene(() => Promise.reject(new Error("down")));

    await scene.readCatalogue();

    expect(scene.catalogueText.setText).toHaveBeenLastCalledWith("The ledger is out of reach.");
    expect(scene.retryButton.setVisible).toHaveBeenLastCalledWith(true);
    expect(scene.confirmButton.setDisabled).toHaveBeenLastCalledWith(true);
  });

  it("should show the ledger out of reach when the answer cannot be taken in", async () => {
    const { scene } = catalogueScene(() => Promise.resolve(RACES));
    vi.spyOn(scene.draft, "catalogueRead").mockImplementation(() => {
      throw new Error("bad catalogue");
    });

    await scene.readCatalogue();

    expect(scene.draft.catalogue).toBe("failed");
    expect(scene.catalogueText.setText).toHaveBeenLastCalledWith("The ledger is out of reach.");
  });

  it("should read the catalogue again on RETRY, the ledger being read and RETRY gone meanwhile", async () => {
    const { scene, read } = catalogueScene(() => Promise.reject(new Error("down")));
    await scene.readCatalogue();
    read.mockImplementation(() => new Promise(() => {}));

    void scene.retryCatalogue();

    expect(read).toHaveBeenCalledTimes(2);
    expect(scene.draft.catalogue).toBe("loading");
    expect(scene.catalogueText.setText).toHaveBeenLastCalledWith("Reading the ledger...");
    expect(scene.retryButton.setVisible).toHaveBeenLastCalledWith(false);
    expect(scene.confirmButton.setDisabled).toHaveBeenLastCalledWith(true);
  });

  it("should drop an answer that comes back after the player left", async () => {
    let answer: (races: unknown) => void = () => {};
    const { scene } = catalogueScene(() => new Promise((ok) => (answer = ok)));
    const asked = scene.readCatalogue();
    const left = scene.draft;
    scene.draft = new CreatorDraft();

    answer(RACES);
    await asked;

    expect(left.catalogue).toBe("ready");
    expect(scene.draft.catalogue).toBe("loading");
    expect(scene.catalogueText.setText).not.toHaveBeenCalled();
  });
});

const { artLoaderStandin, shippedManifest, RESIDENT_ART_PAGES } = await import("@/render/art/artLoader.standin");
const { atlasTextureKey } = await import("@/render/art/library");

// The menus draw only the class sheets: resident art, nothing scene-scoped (FS-C4JWH §A R4).
describe("CharacterCreationScene art loading (FS-C4JWH §B R7)", () => {
  it("should queue the manifest and the resident art only, when the menu is the first to load", () => {
    const art = artLoaderStandin({ manifest: shippedManifest() });
    const menu = Object.assign(new CharacterCreationScene(), art.scene) as unknown as { preload(): void };

    menu.preload();
    art.scene.load.start();

    expect(art.queued.sort()).toEqual(RESIDENT_ART_PAGES.map(atlasTextureKey));
  });

  it("should queue nothing once the resident art is loaded", () => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const menu = Object.assign(new CharacterCreationScene(), art.scene) as unknown as { preload(): void };

    menu.preload();

    expect(art.queued).toEqual([]);
  });

  it("should show no bar once the resident art is loaded (FS-C4JWH §D R17)", () => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const menu = Object.assign(new CharacterCreationScene(), art.scene) as unknown as { preload(): void };

    art.boot({ preload: () => menu.preload() });

    expect(art.drawn).toEqual([]);
  });
});
