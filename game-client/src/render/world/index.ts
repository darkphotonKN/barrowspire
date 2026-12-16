/** The dressed world: ground, walls, roofs, interactables, occlusion (FS-2325V §C.1–§C.6). */
export { BAKE } from "./bake";
export { housesFrom, insideHouse, splitBuildings, type House } from "./houses";
export { buildingAt, hidden, markerShown } from "./indoors";
export { coveredBy, covering } from "./occlusion";
export {
  BLACKOUT,
  Blackout,
  blackoutHole,
  blackoutQuads,
  type BlackoutGeometry,
  type BlackoutOwn,
  type BlackoutStage,
} from "./blackout";
export {
  BlackoutMask,
  MASK_MARGIN,
  maskBounds,
  maskFloor,
  type MaskLook,
  type Stamp,
} from "./blackoutMask";
export {
  BuildingView,
  type BuildingViewOptions,
  type BuildingViewStage,
  type Figure,
  type Occupant,
  type Scenery,
  type Visible,
} from "./buildingView";
export {
  doorGaps,
  doorHead,
  gapDoor,
  planBuildings,
  planCap,
  type BuildingWalls,
  type CapPiece,
  type DoorGap,
  type DoorHead,
  type GapDoor,
  type WallLook,
} from "./buildingLooks";
export {
  SILHOUETTE_ALPHA,
  SILHOUETTE_DEPTH,
  SILHOUETTE_MASK,
  SILHOUETTE_TINT,
  Silhouette,
  type SilhouetteBody,
  type SilhouetteCover,
} from "./silhouette";
export { tileHash, worldSeed, type WorldKind } from "./ground";
export {
  RUN_WORLD_THEME,
  TOWER_BANDS,
  WORLD_THEMES,
  floorBand,
  floorLook,
  type BandLook,
  type FloorBand,
  type FloorLook,
  type WorldTheme,
  type WorldThemeLook,
} from "./worldTheme";
export {
  DRESSING_MAX,
  dressingStatics,
  planDressing,
  type DressingLean,
  type DressingPiece,
} from "./runDressing";
export {
  FIXED_LIGHT_CAP,
  LevelLights,
  TOMB_FIXED_LIGHT_CAP,
  budgetLights,
  interactablePool,
  type FixedLight,
  type FixedLightKind,
} from "./floorLights";
export { footprintHitArea } from "./footprint";
export { INTERACT_RANGE, StairsSet, type StairsStage } from "./stairs";
export { DROP_PILE, paintDropPile, type PileBrush } from "./dropPile";
export { TRAIL_BED_DEPTH, TrailSet, type TrailBrush, type TrailStage } from "./trails";
export {
  FEN_LOOK,
  FIELD_LOOKS,
  MEADOWS_LOOK,
  SANDS_LOOK,
  TOMB_LOOKS,
  WAYFARERS_LOOK,
  doorsInLandmarks,
  fieldGroundEdge,
  fieldLook,
  isOutdoorWorld,
  torchRadius,
  type FieldLook,
} from "./fieldLook";
export {
  TOMB_DRESSING,
  TOMB_FIELDS,
  TOMB_KIT,
  isTombMasonry,
  planTombGlints,
  planTombKeepOuts,
  type TombField,
  type TombKit,
  type TombPiece,
} from "./tombDressing";
export {
  SANDS_DRESSING,
  UNDERFOOT_DEPTH,
  planGoldenDressing,
  type GoldenDressing,
  type GoldenDressingLook,
  type StrewnPiece,
} from "./sandsDressing";
export { AIN_VESHAN_DRESSING, AIN_VESHAN_PATCHES } from "./ainVeshan";
export { planGroundPatches, type GroundPatch, type GroundPatchLooks } from "./groundPatch";
export {
  WAYFARERS_ROADS,
  planBareSignposts,
  planCrossings,
  planRoadPaths,
  type CrossingPiece,
  type RoadLook,
  type RoadPlan,
} from "./wayfarersRoad";
export {
  FEN_DRESSING,
  planFenGround,
  planFenKeepOuts,
  planFenLandmarks,
  type FenLook,
  type FenPiece,
} from "./fenDressing";
export {
  BARRENS_CASTLE,
  BARRENS_ROADS,
  planBarrensGround,
  planBattlefield,
  planBrokenPaving,
  planPatchGrowth,
  type BarrensLook,
} from "./barrensRoads";
export {
  CASTLE_FLOORS,
  CASTLE_FURNISHINGS,
  CASTLE_INTERIOR,
  castlePassage,
  planCastleFurnishings,
  planCastleKeepOuts,
  planRoomFloors,
  type CastleFloor,
  type CastleInteriorLook,
  type InteriorPiece,
} from "./castleDressing";
export {
  castleBase,
  planCastleExterior,
  splitCastle,
  type CastleLook,
  type CastlePiece,
} from "./castleExterior";
export { forestStatics, planVerges, type VergeLean, type VergePiece } from "./forestDressing";
export {
  STAND_CELL,
  TREE_CAP,
  planTreeStands,
  standSheet,
  type StandTree,
  type TreeStandLook,
} from "./treeStands";
export {
  planDenHollows,
  planKeepOutDressing,
  planRoadHome,
  planStillWater,
  planWaterTiles,
  standInKinds,
  type DenHollow,
  type FieldDressingLook,
  type FieldPiece,
  type KeepOut,
  type PropArt,
  type PropLook,
  type RoadHome,
  type WaterSurface,
} from "./fieldDressing";
export {
  GroundLayer,
  Occluders,
  PLACEHOLDER_STONE,
  addBuildings,
  addDressing,
  addGables,
  addPerimeter,
  addProp,
  addRoof,
  addWallPieces,
  addWalls,
  addWildEdge,
  coverOf,
  hasWallArt,
  showLook,
  showState,
  slabCover,
  wildFrame,
  type BuildingOptions,
  type BuildingPart,
  type BuiltBuilding,
  type Cover,
  type BuiltParts,
  type BuiltDressing,
  type BuiltPerimeter,
  type BuiltWalls,
  type FloorGround,
  type WildEdgeDrawn,
} from "./scene";
export {
  planWildEdge,
  type EdgeFlat,
  type EdgeKit,
  type EdgePiece,
  type EdgeRun,
  type WildEdgePlan,
  type WildFlat,
  type WildGate,
  type WildStanding,
} from "./wildEdge";
export { EDGE_KITS, edgeKitOf } from "./edgeKits";
