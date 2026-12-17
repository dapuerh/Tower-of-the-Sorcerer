export type KeyColor = 'yellow' | 'blue' | 'red';
export type Direction = 'up' | 'down' | 'left' | 'right';
export type GameDifficulty = 'easy' | 'normal';
export type MonsterTrait =
  | 'first_strike'
  | 'magic_attack'
  | 'poison'
  | 'weaken'
  | 'life_drain'
  | 'sturdy'
  | 'irritable'
  | 'frenzied'
  | 'ferocious';
export type PoisonLevel = 0 | 1 | 2 | 3;
export type WeakenLevel = 0 | 1 | 2 | 3;
export type EndingRank = 'F' | 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS';

export interface HeroStatuses {
  poisonLevel: PoisonLevel;
  weakenLevel?: WeakenLevel;
  /** 預留其他異常狀態（如詛咒、燃燒等）可與中毒／衰弱疊加顯示 */
  extra?: string[];
}

export interface HeroTools {
  monsterBook: boolean;
  teleporter: boolean;
}

export interface PoisonStageConfig {
  damagePerStep: number;
  /** 0 ~ 1 之間的觸發機率（例如 0.06 代表怪物每次攻擊 6% 機率觸發） */
  triggerChance: number;
}

export interface PoisonConfig {
  stages: [PoisonStageConfig, PoisonStageConfig, PoisonStageConfig];
}

export interface CombatThresholdConfig {
  /** 攻擊力臨界點（預設 20）：勇者攻擊低於怪物防禦在 0~atkThreshold 內造成 1 點傷害，超過則為 0 */
  atkThreshold: number;
  /** 防禦力臨界點（預設 20）：勇者防禦高於怪物攻擊在 0~defThreshold 內受到 1 點傷害，超過則為 0 */
  defThreshold: number;
}

export interface GridPos {
  x: number;
  y: number;
}

export interface KeyInventory {
  yellow: number;
  blue: number;
  red: number;
}

export interface HeroStats {
  hp: number;
  atk: number;
  def: number;
  /** 暴擊率（%），範圍 1% ~ 99%，預設 5% */
  critRate?: number;
  /** 暴擊傷害（%），範圍 150% ~ 500%，預設 150% */
  critDamage?: number;
  gold: number;
  exp: number;
  keys: KeyInventory;
}

export interface ShopConfig {
  name: string;
  pricingMode: 'linear' | 'fixed';
  baseCost: number;
  costStep: number;
  hpGain: number;
  atkGain: number;
  defGain: number;
  antidoteCost?: number;
}

export interface GameConfig {
  gridWidth: number;
  gridHeight: number;
  initialHero: HeroStats;
  startFloor: number;
  startPos: GridPos;
  shop: ShopConfig;
  bossMonsterId?: string;
  trueBossMonsterId?: string;
  poison: PoisonConfig;
  /** 勇者攻防臨界點設定（僅供後台調整，遊戲面板不顯示） */
  combatThresholds?: CombatThresholdConfig;
  /** 隨機生成模式：除固定樓層（-1F/0F/25F/51F）外，每次重啟遊戲自動重新隨機生成每層地形與怪物 */
  randomMode: boolean;
}

export type GateCondition =
  | { kind: 'defeat_monsters'; monsterIds: string[]; floorNumber?: number }
  | { kind: 'flag_equals'; flag: string; value: boolean }
  | { kind: 'var_gte'; variable: string; minValue: number }
  | { kind: 'all'; conditions: GateCondition[] };

export interface IronGateDef {
  id: string;
  name: string;
  spriteKey: string;
  description: string;
  condition: GateCondition;
}

/** 變量定義（專案預設的 [變量編號]（不可編輯，var001～var099）、[變量名稱] 與初始 [變量數值]） */
export interface VariableDef {
  id?: string;
  name: string;
  initialValue: number;
  description?: string;
}

/** 變量增減動作 */
export interface VariableChange {
  variable: string;
  op: 'add' | 'set';
  amount: number;
}

/** 對話互動選項 */
export interface DialogueChoice {
  id: string;
  label: string;
  variableChanges?: VariableChange[];
  responseText?: string;
  /** 指定跳轉至第幾段對話（0-based）；未指定時繼續下一段 */
  nextLineIndex?: number | null;
  /** 若為 true，選擇後直接結束事件對話 */
  endDialogue?: boolean;
  /** 若為 true，選擇後結束對話並將此 NPC / 事件從地圖移除 */
  disappearOnEnd?: boolean;
}

/** 單段對話內容 */
export interface DialogueEntry {
  id: string;
  speaker?: string;
  text: string;
  variableChanges?: VariableChange[];
  choices?: DialogueChoice[];
}

/** NPC / 空白事件的條件現身設定（例如 [變量名稱001] >= 5） */
export interface EventAppearCondition {
  variable: string;
  operator: 'gte' | 'lte' | 'eq' | 'gt' | 'lt';
  value: number;
}

export interface NpcDef {
  id: string;
  name: string;
  spriteKey: string;
  /** 'npc' = 實體 NPC（碰觸觸發）；'blank_event' = 空白事件（遊玩時隱藏，踩中觸發） */
  eventKind?: 'npc' | 'blank_event';
  dialogue: string;
  /** 獨立事件多段對話、選項與變量增減 */
  dialogues?: DialogueEntry[];
  flagToSet: string;
  disappearAfterTalk?: boolean;
  /** 條件現身：未達成前於遊玩模式中隱藏且不阻擋；達成後即時現身 */
  appearCondition?: EventAppearCondition | null;
}

export interface ActiveEventSession {
  floor: number;
  pos: GridPos;
  facing: Direction;
  npcId: string;
  npcName: string;
  spriteKey: string;
  eventKind: 'npc' | 'blank_event';
  dialogues: DialogueEntry[];
  currentIndex: number;
  choiceResponseText: string | null;
  pendingNextIndex: number | 'end' | null;
  appliedEntryIds: string[];
  varChangeLogs: string[];
  appearedNotices: string[];
  heroSteppedOn: boolean;
  /** 若選項指定「對話結束並從地圖消失」，於結束會話時強制清除該格物件 */
  forceDisappearOnEnd?: boolean;
}

export type EndingType = 'normal_end' | 'true_end';

export interface MonsterDef {
  id: string;
  name: string;
  hp: number;
  atk: number;
  def: number;
  /** 暴擊率（%），範圍 1% ~ 99%；未指定時依特性（暴躁20%/狂暴30%/兇暴40%）或預設 5% */
  critRate?: number;
  /** 暴擊傷害（%），範圍 150% ~ 500%；未指定時依特性（暴躁200%/狂暴300%/兇暴400%）或預設 150% */
  critDamage?: number;
  gold: number;
  exp: number;
  color: string;
  spriteKey: string;
  traits: MonsterTrait[];
  isBoss?: boolean;
}

export type ItemCategory = 'key' | 'potion' | 'gem' | 'equipment' | 'special';

export interface ItemEffect {
  hp?: number;
  atk?: number;
  def?: number;
  critRate?: number;
  critDamage?: number;
  gold?: number;
  keyColor?: KeyColor;
  keyAmount?: number;
  curePoison?: boolean;
  unlockTool?: 'monster_book' | 'teleporter';
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  effect: ItemEffect;
  color: string;
  spriteKey: string;
  description: string;
}

/**
 * 格子物件 ID 命名規約：
 * - 內建地形：'floor' | 'wall' | 'stairs_up' | 'stairs_down'
 * - 門：'door_yellow' | 'door_blue' | 'door_red'
 * - 鐵門閘：'gate_iron' | 'gate:<gateId>'
 * - NPC：'npc_shop' | 'npc:<npcId>'
 * - 道具：'item:<itemId>'
 * - 怪物：'monster:<monsterId>'
 */
export type CellId = string;

export interface FloorDef {
  floorNumber: number;
  name: string;
  grid: CellId[][];
  upStairPos: GridPos | null;
  downStairPos: GridPos | null;
  /** 若為 true，隨機生成模式將完整保留本層固定配置（如 -1F / 0F / 25F / 51F） */
  fixed?: boolean;
  /** 若為 true，代表隱藏樓層（未解鎖前不在提示中公開） */
  hidden?: boolean;
  /** 隱藏下樓梯條件：未達成前隱藏為地板；達成條件後於 downStairPos 自動顯現 stairs_down */
  hiddenDownStairCondition?: GateCondition;
}

export type TowerProjectMode = 'fixed' | 'roguelike';

export interface ProjectEntryMeta {
  /** 專案文件識別碼，例如 play00、play01、roguelike00、roguelike01 */
  id: string;
  /** 專案版本類型（建立後鎖定不可於編輯頁切換） */
  mode: TowerProjectMode;
  /** GitHub Pages 公開路徑代碼，例如 play-00、play-01、roguelike-00 */
  slug: string;
  /** 相對於儲存庫根目錄的文件路徑，例如 projedit/play/play00.json */
  filePath: string;
  title: string;
  /** 遊玩窗口顯示標題（可於後台自訂） */
  playTitle?: string;
  /** 是否為受保護的系統樣板（不可刪除、不可儲存或上傳，僅能透過 Antigravity 修改） */
  isSystemTemplate?: boolean;
  floorCount: number;
  updatedAt: string;
  /** 來源標記（repo = 倉庫內建/已發布, local = 瀏覽器本機暫存） */
  source?: 'repo' | 'local';
}

export interface TowerProjectData {
  schemaVersion: number;
  meta: {
    /** 專案文件 ID（play00、play01、roguelike00 等；建立後鎖定不可更改） */
    projectId?: string;
    /** 專案模式（fixed = 固定樓層版本, roguelike = 隨機生成版本；建立後鎖定不可更改） */
    projectMode?: TowerProjectMode;
    /** 專案名稱（建立後可於後台修改） */
    title: string;
    /** 遊玩窗口標題名字（建立後可於後台修改） */
    playTitle?: string;
    /** 是否為受保護的系統樣板 */
    isSystemTemplate?: boolean;
    description: string;
    updatedAt: string;
  };
  config: GameConfig;
  monsters: Record<string, MonsterDef>;
  items: Record<string, ItemDef>;
  gates?: Record<string, IronGateDef>;
  npcs?: Record<string, NpcDef>;
  /** 專案自訂變量清單（[變量名稱] 與初始 [變量數值]） */
  variables?: VariableDef[];
  floors: FloorDef[];
}

export interface CombatResult {
  canDefeat: boolean;
  reason?: 'cannot_pierce' | 'insufficient_hp';
  heroDmgPerHit: number;
  monsterDmgPerHit: number;
  turns: number;
  heroHitsTaken: number;
  totalHpLoss: number;
}

export interface StatusMessage {
  id: number;
  text: string;
  tone: 'info' | 'combat' | 'warning' | 'success';
}

export interface FloatingEffect {
  id: number;
  floor: number;
  pos: GridPos;
  text: string;
  color: string;
  createdAt: number;
}

export interface FloorStairPositions {
  upStairPos: GridPos | null;
  downStairPos: GridPos | null;
  upStairs?: GridPos[];
  downStairs?: GridPos[];
}

export interface GameRuntimeState {
  hero: HeroStats & {
    pos: GridPos;
    facing: Direction;
    statuses: HeroStatuses;
    tools: HeroTools;
  };
  currentFloor: number;
  visitedFloors: number[];
  floorGrids: Record<number, CellId[][]>;
  floorStairs: Record<number, FloorStairPositions>;
  runSeed: string | null;
  difficulty?: GameDifficulty;
  /** 本局除 51 層與隱藏層（-1/F）外所有一般樓層怪物之 EXP 總和，用於結算 F~A 結局等級 */
  totalNormalMonsterExp?: number;
  shopPurchases: number;
  status: 'playing' | 'victory' | 'gameover';
  endingType?: EndingType;
  flags: Record<string, boolean>;
  variables: Record<string, number>;
  openedGates: string[];
  isTestSession: boolean;
  lastMessage: StatusMessage | null;
  defeatedCount: number;
}

export interface SaveSlot {
  slotId: number;
  savedAt: string;
  floorName: string;
  floorNumber: number;
  runSeed?: string | null;
  difficulty?: GameDifficulty;
  saveCode?: string;
  balanceHash?: string;
  heroSummary: Pick<HeroStats, 'hp' | 'atk' | 'def' | 'gold'>;
  runtime: GameRuntimeState;
}

export interface BattleSession {
  floor: number;
  targetPos: GridPos;
  facing: Direction;
  monsterId: string;
  monsterName: string;
  monsterSpriteKey: string;
  monsterColor: string;
  monsterMaxHp: number;
  monsterHp: number;
  monsterAtk: number;
  monsterBaseDef: number;
  monsterDef: number;
  monsterCritRate: number;
  monsterCritDamage: number;
  monsterTraits: MonsterTrait[];
  heroStartHp: number;
  heroHp: number;
  heroBaseAtk: number;
  heroBaseDef: number;
  heroAtk: number;
  heroDef: number;
  heroCritRate: number;
  heroCritDamage: number;
  heroPoisonLevel: PoisonLevel;
  heroWeakenLevel: WeakenLevel;
  /** 本場戰鬥是否已觸發過中毒（每場最多觸發一次，不連續升階） */
  poisonTriggeredInBattle: boolean;
  /** 本場戰鬥是否已觸發過衰弱（每場最多觸發一次，不連續升階） */
  weakenTriggeredInBattle: boolean;
  atkThreshold: number;
  defThreshold: number;
  nextAttacker: 'hero' | 'monster';
  turnCount: number;
  lastAction: {
    attacker: 'hero' | 'monster';
    damage: number;
    isCrit?: boolean;
    drainedHp?: number;
    triggeredPoisonLevel?: PoisonLevel;
    triggeredWeakenLevel?: WeakenLevel;
    seq: number;
  } | null;
  outcome: 'ongoing' | 'victory' | 'defeat';
}

export type AppMode = 'play' | 'editor' | 'manager' | 'cheat';

export type PlayScreen = 'title' | 'playing' | 'exited';

export type IndependentEventTemplate = 'npc_jack' | 'npc_prisoner' | 'blank_event';

export type EditorToolMode =
  | { kind: 'paint'; cellId: CellId }
  | { kind: 'place_event_template'; template: IndependentEventTemplate }
  | { kind: 'edit_event' }
  | { kind: 'set_start' }
  | { kind: 'set_up_stair' }
  | { kind: 'set_down_stair' };
