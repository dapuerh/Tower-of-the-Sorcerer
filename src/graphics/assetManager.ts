import type { PendingGithubAsset } from './githubAssetSync';

export type AssetCategory = 'hero' | 'tiles' | 'items' | 'monsters';

export interface AssetEntryMeta {
  key: string;
  label: string;
  category: AssetCategory;
  path: string;
  /** 對應內建程式化像素圖示的 spriteKey（用於無外部圖時預覽） */
  previewSpriteKey: string;
  /** 對應內建程式化像素圖示的預設色票（用於無外部圖時預覽） */
  previewColor?: string;
}

/**
 * 所有外部 PNG 素材的完整定義（含分類、顯示名稱與專案根目錄相對路徑）。
 */
export const ASSET_CATALOG: AssetEntryMeta[] = [
  // Hero
  { key: 'hero', label: '勇者主角', category: 'hero', path: 'assets/images/hero/hero.png', previewSpriteKey: 'hero_down' },

  // Tiles & Doors & NPC
  { key: 'floor', label: '石磚地板', category: 'tiles', path: 'assets/images/tiles/floor.png', previewSpriteKey: 'tile_floor' },
  { key: 'wall', label: '地牢石牆', category: 'tiles', path: 'assets/images/tiles/wall.png', previewSpriteKey: 'tile_wall' },
  { key: 'wall_stone_2', label: '石牆 2（魔王城牆）', category: 'tiles', path: 'assets/images/tiles/wall_stone_2.png', previewSpriteKey: 'tile_wall_2' },
  { key: 'wall_stone_3', label: '石牆 3（深淵岩牆）', category: 'tiles', path: 'assets/images/tiles/wall_stone_3.png', previewSpriteKey: 'tile_wall_3' },
  { key: 'wall_lava', label: '熔岩牆', category: 'tiles', path: 'assets/images/tiles/wall_lava.png', previewSpriteKey: 'tile_wall_lava' },
  { key: 'stairs_up', label: '上樓梯', category: 'tiles', path: 'assets/images/tiles/stairs_up.png', previewSpriteKey: 'tile_stairs_up' },
  { key: 'stairs_down', label: '下樓梯', category: 'tiles', path: 'assets/images/tiles/stairs_down.png', previewSpriteKey: 'tile_stairs_down' },
  { key: 'door_yellow', label: '黃門', category: 'tiles', path: 'assets/images/tiles/door_yellow.png', previewSpriteKey: 'door_yellow' },
  { key: 'door_blue', label: '藍門', category: 'tiles', path: 'assets/images/tiles/door_blue.png', previewSpriteKey: 'door_blue' },
  { key: 'door_red', label: '紅門', category: 'tiles', path: 'assets/images/tiles/door_red.png', previewSpriteKey: 'door_red' },
  { key: 'gate_iron', label: '鐵門閘', category: 'tiles', path: 'assets/images/tiles/gate_iron.png', previewSpriteKey: 'gate_iron' },
  { key: 'npc_shop', label: '金幣商店 NPC', category: 'tiles', path: 'assets/images/tiles/npc_shop.png', previewSpriteKey: 'npc_shop' },
  { key: 'npc_prisoner', label: '25F 神秘賢者 NPC', category: 'tiles', path: 'assets/images/tiles/npc_prisoner.png', previewSpriteKey: 'npc_prisoner' },
  { key: 'npc_jack', label: '傑克 NPC', category: 'tiles', path: 'assets/images/tiles/npc_jack.png', previewSpriteKey: 'npc_jack' },

  // Items
  { key: 'key_yellow', label: '黃鑰匙', category: 'items', path: 'assets/images/items/key_yellow.png', previewSpriteKey: 'key_yellow' },
  { key: 'key_blue', label: '藍鑰匙', category: 'items', path: 'assets/images/items/key_blue.png', previewSpriteKey: 'key_blue' },
  { key: 'key_red', label: '紅鑰匙', category: 'items', path: 'assets/images/items/key_red.png', previewSpriteKey: 'key_red' },
  { key: 'gem_red', label: '紅寶石', category: 'items', path: 'assets/images/items/gem_red.png', previewSpriteKey: 'gem_red' },
  { key: 'gem_blue', label: '藍寶石', category: 'items', path: 'assets/images/items/gem_blue.png', previewSpriteKey: 'gem_blue' },
  { key: 'gem_ruby', label: '巨型紅寶石', category: 'items', path: 'assets/images/items/gem_ruby.png', previewSpriteKey: 'gem_ruby' },
  { key: 'gem_sapphire', label: '巨型藍寶石', category: 'items', path: 'assets/images/items/gem_sapphire.png', previewSpriteKey: 'gem_sapphire' },
  { key: 'gem_yellow', label: '黃寶石', category: 'items', path: 'assets/images/items/gem_yellow.png', previewSpriteKey: 'gem_yellow' },
  { key: 'gem_yellow_large', label: '大黃寶石', category: 'items', path: 'assets/images/items/gem_yellow_large.png', previewSpriteKey: 'gem_yellow_large' },
  { key: 'potion_small', label: '小血瓶', category: 'items', path: 'assets/images/items/potion_small.png', previewSpriteKey: 'potion_small' },
  { key: 'potion_large', label: '大血瓶', category: 'items', path: 'assets/images/items/potion_large.png', previewSpriteKey: 'potion_large' },
  { key: 'potion_elixir', label: '聖水藥劑', category: 'items', path: 'assets/images/items/potion_elixir.png', previewSpriteKey: 'potion_elixir' },
  { key: 'antidote', label: '解毒藥水', category: 'items', path: 'assets/images/items/antidote.png', previewSpriteKey: 'potion_antidote' },
  { key: 'sword_iron', label: '精鍛鐵劍', category: 'items', path: 'assets/images/items/sword_iron.png', previewSpriteKey: 'sword_iron' },
  { key: 'shield_iron', label: '騎士鐵盾', category: 'items', path: 'assets/images/items/shield_iron.png', previewSpriteKey: 'shield_iron' },
  { key: 'sword_steel', label: '精鋼長劍', category: 'items', path: 'assets/images/items/sword_steel.png', previewSpriteKey: 'sword_steel' },
  { key: 'shield_steel', label: '鋼鐵大盾', category: 'items', path: 'assets/images/items/shield_steel.png', previewSpriteKey: 'shield_steel' },
  { key: 'sword_knight', label: '騎士聖劍', category: 'items', path: 'assets/images/items/sword_knight.png', previewSpriteKey: 'sword_knight' },
  { key: 'shield_knight', label: '聖銀巨盾', category: 'items', path: 'assets/images/items/shield_knight.png', previewSpriteKey: 'shield_knight' },
  { key: 'sword_sacred', label: '神聖屠龍劍', category: 'items', path: 'assets/images/items/sword_sacred.png', previewSpriteKey: 'sword_sacred' },
  { key: 'shield_sacred', label: '神聖龍鱗盾', category: 'items', path: 'assets/images/items/shield_sacred.png', previewSpriteKey: 'shield_sacred' },
  { key: 'sword_abyss', label: '虛空審判劍', category: 'items', path: 'assets/images/items/sword_abyss.png', previewSpriteKey: 'sword_abyss' },
  { key: 'shield_abyss', label: '虛空聖光盾', category: 'items', path: 'assets/images/items/shield_abyss.png', previewSpriteKey: 'shield_abyss' },
  { key: 'tool_book', label: '道具：圖鑑', category: 'items', path: 'assets/images/items/tool_book.png', previewSpriteKey: 'tool_book' },
  { key: 'tool_teleporter', label: '道具：傳送', category: 'items', path: 'assets/images/items/tool_teleporter.png', previewSpriteKey: 'tool_teleporter' },

  // Monsters (共 60 種)
  // Zone 1 (12)
  { key: 'slime_green', label: '綠史萊姆', category: 'monsters', path: 'assets/images/monsters/slime_green.png', previewSpriteKey: 'monster_slime_green', previewColor: '#4cd97b' },
  { key: 'rat_cave', label: '洞窟巨鼠', category: 'monsters', path: 'assets/images/monsters/rat_cave.png', previewSpriteKey: 'monster_rat', previewColor: '#9e7b5a' },
  { key: 'slime_red', label: '紅史萊姆', category: 'monsters', path: 'assets/images/monsters/slime_red.png', previewSpriteKey: 'monster_slime_red', previewColor: '#f06464' },
  { key: 'goblin_scout', label: '哥布林斥候', category: 'monsters', path: 'assets/images/monsters/goblin_scout.png', previewSpriteKey: 'monster_goblin', previewColor: '#5da84e' },
  { key: 'slime_poison', label: '劇毒史萊姆', category: 'monsters', path: 'assets/images/monsters/slime_poison.png', previewSpriteKey: 'monster_slime_poison', previewColor: '#a45de8' },
  { key: 'bat_small', label: '小蝙蝠', category: 'monsters', path: 'assets/images/monsters/bat_small.png', previewSpriteKey: 'monster_bat', previewColor: '#9a7cf0' },
  { key: 'slime_blue', label: '冰霜史萊姆', category: 'monsters', path: 'assets/images/monsters/slime_blue.png', previewSpriteKey: 'monster_slime_green', previewColor: '#4ea8f0' },
  { key: 'rat_plague', label: '瘟疫毒鼠', category: 'monsters', path: 'assets/images/monsters/rat_plague.png', previewSpriteKey: 'monster_rat', previewColor: '#6c8c42' },
  { key: 'goblin_warrior', label: '哥布林戰士', category: 'monsters', path: 'assets/images/monsters/goblin_warrior.png', previewSpriteKey: 'monster_goblin', previewColor: '#3f8c47' },
  { key: 'skeleton', label: '骷髏人', category: 'monsters', path: 'assets/images/monsters/skeleton.png', previewSpriteKey: 'monster_skeleton', previewColor: '#e4e4e7' },
  { key: 'zombie_rotten', label: '腐朽行屍', category: 'monsters', path: 'assets/images/monsters/zombie_rotten.png', previewSpriteKey: 'monster_zombie', previewColor: '#6f8f67' },
  { key: 'imp_fire', label: '火焰小鬼', category: 'monsters', path: 'assets/images/monsters/imp_fire.png', previewSpriteKey: 'monster_imp', previewColor: '#e85d3c' },
  // Zone 2 (11)
  { key: 'mage_apprentice', label: '初級法師', category: 'monsters', path: 'assets/images/monsters/mage_apprentice.png', previewSpriteKey: 'monster_mage', previewColor: '#4dc9e6' },
  { key: 'skeleton_archer', label: '骷髏弓手', category: 'monsters', path: 'assets/images/monsters/skeleton_archer.png', previewSpriteKey: 'monster_skeleton', previewColor: '#cbd5e1' },
  { key: 'slime_king', label: '史萊姆王', category: 'monsters', path: 'assets/images/monsters/slime_king.png', previewSpriteKey: 'monster_slime_red', previewColor: '#f5b82e' },
  { key: 'goblin_shaman', label: '哥布林薩滿', category: 'monsters', path: 'assets/images/monsters/goblin_shaman.png', previewSpriteKey: 'monster_goblin', previewColor: '#7c4dd4' },
  { key: 'orc_warrior', label: '獸人戰士', category: 'monsters', path: 'assets/images/monsters/orc_warrior.png', previewSpriteKey: 'monster_orc', previewColor: '#63a844' },
  { key: 'zombie_ghoul', label: '食屍鬼', category: 'monsters', path: 'assets/images/monsters/zombie_ghoul.png', previewSpriteKey: 'monster_zombie', previewColor: '#5a7a70' },
  { key: 'spider_venom', label: '劇毒蜘蛛', category: 'monsters', path: 'assets/images/monsters/spider_venom.png', previewSpriteKey: 'monster_spider', previewColor: '#733899' },
  { key: 'skeleton_captain', label: '骷髏隊長', category: 'monsters', path: 'assets/images/monsters/skeleton_captain.png', previewSpriteKey: 'monster_skeleton_captain', previewColor: '#d4d4d8' },
  { key: 'imp_shadow', label: '暗影小鬼', category: 'monsters', path: 'assets/images/monsters/imp_shadow.png', previewSpriteKey: 'monster_imp', previewColor: '#7c3aed' },
  { key: 'orc_berserker', label: '獸人狂戰士', category: 'monsters', path: 'assets/images/monsters/orc_berserker.png', previewSpriteKey: 'monster_orc', previewColor: '#a33b2e' },
  { key: 'bat_vampire', label: '吸血大蝙蝠', category: 'monsters', path: 'assets/images/monsters/bat_vampire.png', previewSpriteKey: 'monster_bat_vampire', previewColor: '#a3264d' },
  // Zone 3 (11)
  { key: 'spider_widow', label: '黑寡婦魔蛛', category: 'monsters', path: 'assets/images/monsters/spider_widow.png', previewSpriteKey: 'monster_spider', previewColor: '#c92a49' },
  { key: 'ghost_wraith', label: '幽冥怨靈', category: 'monsters', path: 'assets/images/monsters/ghost_wraith.png', previewSpriteKey: 'monster_ghost', previewColor: '#68b2d4' },
  { key: 'elemental_fire', label: '烈焰元素', category: 'monsters', path: 'assets/images/monsters/elemental_fire.png', previewSpriteKey: 'monster_elemental', previewColor: '#f97316' },
  { key: 'minotaur_guard', label: '牛頭人衛兵', category: 'monsters', path: 'assets/images/monsters/minotaur_guard.png', previewSpriteKey: 'monster_minotaur', previewColor: '#9c5a3c' },
  { key: 'knight_cursed', label: '詛咒騎士', category: 'monsters', path: 'assets/images/monsters/knight_cursed.png', previewSpriteKey: 'monster_boss', previewColor: '#5b4682' },
  { key: 'knight_boss', label: '黑暗騎士', category: 'monsters', path: 'assets/images/monsters/knight_boss.png', previewSpriteKey: 'monster_boss', previewColor: '#4c546e' },
  { key: 'mage_crimson', label: '紅衣大法師', category: 'monsters', path: 'assets/images/monsters/mage_crimson.png', previewSpriteKey: 'monster_mage_crimson', previewColor: '#c92e46' },
  { key: 'zombie_mummy', label: '黃金木乃伊', category: 'monsters', path: 'assets/images/monsters/zombie_mummy.png', previewSpriteKey: 'monster_zombie', previewColor: '#c9a959' },
  { key: 'ghost_banshee', label: '哀嚎女妖', category: 'monsters', path: 'assets/images/monsters/ghost_banshee.png', previewSpriteKey: 'monster_ghost', previewColor: '#9d74e8' },
  { key: 'elemental_ice', label: '寒冰元素', category: 'monsters', path: 'assets/images/monsters/elemental_ice.png', previewSpriteKey: 'monster_elemental', previewColor: '#38bdf8' },
  { key: 'minotaur_chief', label: '牛頭人酋長', category: 'monsters', path: 'assets/images/monsters/minotaur_chief.png', previewSpriteKey: 'monster_minotaur', previewColor: '#7d2929' },
  // Zone 4 (11)
  { key: 'golem_stone', label: '石像鬼魔像', category: 'monsters', path: 'assets/images/monsters/golem_stone.png', previewSpriteKey: 'monster_golem', previewColor: '#757d8a' },
  { key: 'scorpion_king', label: '赤毒魔蠍', category: 'monsters', path: 'assets/images/monsters/scorpion_king.png', previewSpriteKey: 'monster_scorpion', previewColor: '#b83227' },
  { key: 'golem_iron', label: '黑鐵魔像', category: 'monsters', path: 'assets/images/monsters/golem_iron.png', previewSpriteKey: 'monster_golem', previewColor: '#475569' },
  { key: 'reaper_soul', label: '噬魂死神', category: 'monsters', path: 'assets/images/monsters/reaper_soul.png', previewSpriteKey: 'monster_reaper', previewColor: '#6b21a8' },
  { key: 'elemental_storm', label: '雷霆元素', category: 'monsters', path: 'assets/images/monsters/elemental_storm.png', previewSpriteKey: 'monster_elemental', previewColor: '#eab308' },
  { key: 'orc_warlord', label: '獸人督軍', category: 'monsters', path: 'assets/images/monsters/orc_warlord.png', previewSpriteKey: 'monster_orc', previewColor: '#365314' },
  { key: 'bat_crimson_lord', label: '血月蝠王', category: 'monsters', path: 'assets/images/monsters/bat_crimson_lord.png', previewSpriteKey: 'monster_bat_vampire', previewColor: '#7f1d1d' },
  { key: 'vampire_countess', label: '血族女伯爵', category: 'monsters', path: 'assets/images/monsters/vampire_countess.png', previewSpriteKey: 'monster_vampire', previewColor: '#be185d' },
  { key: 'knight_paladin_dark', label: '墮落聖騎士', category: 'monsters', path: 'assets/images/monsters/knight_paladin_dark.png', previewSpriteKey: 'monster_boss', previewColor: '#312e81' },
  { key: 'scorpion_abyss', label: '深淵冥蠍', category: 'monsters', path: 'assets/images/monsters/scorpion_abyss.png', previewSpriteKey: 'monster_scorpion', previewColor: '#581c87' },
  { key: 'mage_frost_arch', label: '霜凍大魔導', category: 'monsters', path: 'assets/images/monsters/mage_frost_arch.png', previewSpriteKey: 'monster_mage_crimson', previewColor: '#0284c7' },
  // Zone 5 (11)
  { key: 'vampire_lord', label: '血族伯爵', category: 'monsters', path: 'assets/images/monsters/vampire_lord.png', previewSpriteKey: 'monster_vampire', previewColor: '#8f1d38' },
  { key: 'golem_obsidian', label: '黑曜石巨像', category: 'monsters', path: 'assets/images/monsters/golem_obsidian.png', previewSpriteKey: 'monster_golem', previewColor: '#3b2f4a' },
  { key: 'reaper_abyss', label: '深淵收割者', category: 'monsters', path: 'assets/images/monsters/reaper_abyss.png', previewSpriteKey: 'monster_reaper', previewColor: '#991b1b' },
  { key: 'seraph_fallen', label: '墮落熾天使', category: 'monsters', path: 'assets/images/monsters/seraph_fallen.png', previewSpriteKey: 'monster_seraph', previewColor: '#d97706' },
  { key: 'dragon_frost', label: '冰霜古龍', category: 'monsters', path: 'assets/images/monsters/dragon_frost.png', previewSpriteKey: 'monster_dragon', previewColor: '#0ea5e9' },
  { key: 'dragon_wyvern', label: '深淵魔龍', category: 'monsters', path: 'assets/images/monsters/dragon_wyvern.png', previewSpriteKey: 'monster_dragon', previewColor: '#347a4c' },
  { key: 'lich_archmage', label: '死靈大巫妖', category: 'monsters', path: 'assets/images/monsters/lich_archmage.png', previewSpriteKey: 'monster_lich', previewColor: '#244b59' },
  { key: 'dragon_crimson', label: '煉獄紅龍', category: 'monsters', path: 'assets/images/monsters/dragon_crimson.png', previewSpriteKey: 'monster_dragon', previewColor: '#dc2626' },
  { key: 'seraph_void', label: '虛空審判天使', category: 'monsters', path: 'assets/images/monsters/seraph_void.png', previewSpriteKey: 'monster_seraph', previewColor: '#a855f7' },
  { key: 'lich_emperor', label: '冥界巫妖王', category: 'monsters', path: 'assets/images/monsters/lich_emperor.png', previewSpriteKey: 'monster_lich', previewColor: '#0f766e' },
  { key: 'reaper_overlord', label: '終焉冥王', category: 'monsters', path: 'assets/images/monsters/reaper_overlord.png', previewSpriteKey: 'monster_reaper', previewColor: '#be123c' },
  // 最頂層 & 最底層 Bosses (4)
  { key: 'mini_boss_fire', label: '最頂層小BOSS·熾焰魔將', category: 'monsters', path: 'assets/images/monsters/mini_boss_fire.png', previewSpriteKey: 'monster_mini_boss_fire', previewColor: '#c23b22' },
  { key: 'mini_boss_ice', label: '最頂層小BOSS·冥霜魔將', category: 'monsters', path: 'assets/images/monsters/mini_boss_ice.png', previewSpriteKey: 'monster_mini_boss_ice', previewColor: '#1f5f99' },
  { key: 'boss_red', label: '最頂層終焉魔王', category: 'monsters', path: 'assets/images/monsters/boss_red.png', previewSpriteKey: 'monster_demon_lord', previewColor: '#b51d2d' },
  { key: 'true_boss', label: '最底層真.BOSS·虛空主宰', category: 'monsters', path: 'assets/images/monsters/true_boss.png', previewSpriteKey: 'monster_true_boss', previewColor: '#c026d3' },
];

export const ASSET_PATHS: Record<string, string> = Object.fromEntries(
  ASSET_CATALOG.map((item) => [item.key, item.path]),
);

const LOCAL_OVERRIDE_STORAGE_KEY = 'magic_tower_custom_assets_v1';

/**
 * 引擎內部 spriteKey 與外部圖片鍵值的別名對應表
 */
const KEY_ALIASES: Record<string, string[]> = {
  hero_down: ['hero'],
  hero_up: ['hero'],
  hero_left: ['hero'],
  hero_right: ['hero'],
  tile_floor: ['floor'],
  tile_wall: ['wall'],
  tile_wall_2: ['wall_stone_2'],
  tile_wall_3: ['wall_stone_3'],
  tile_wall_lava: ['wall_lava'],
  tile_stairs_up: ['stairs_up'],
  tile_stairs_down: ['stairs_down'],
  potion_antidote: ['antidote'],
  monster_slime_green: ['slime_green'],
  monster_slime_red: ['slime_red'],
  monster_slime_poison: ['slime_poison'],
  monster_rat: ['rat_cave'],
  monster_goblin: ['goblin_scout'],
  monster_bat: ['bat_small'],
  monster_bat_vampire: ['bat_vampire'],
  monster_skeleton: ['skeleton'],
  monster_skeleton_captain: ['skeleton_captain'],
  monster_zombie: ['zombie_rotten'],
  monster_imp: ['imp_fire'],
  monster_orc: ['orc_warrior'],
  monster_spider: ['spider_venom'],
  monster_ghost: ['ghost_wraith'],
  monster_mage: ['mage_apprentice'],
  monster_mage_crimson: ['mage_crimson'],
  monster_elemental: ['elemental_fire'],
  monster_minotaur: ['minotaur_guard'],
  monster_boss: ['knight_boss', 'boss_red'],
  monster_golem: ['golem_stone'],
  monster_scorpion: ['scorpion_king'],
  monster_reaper: ['reaper_soul'],
  monster_vampire: ['vampire_lord'],
  monster_seraph: ['seraph_fallen'],
  monster_dragon: ['dragon_wyvern'],
  monster_lich: ['lich_archmage'],
  monster_mini_boss_fire: ['mini_boss_fire'],
  monster_mini_boss_ice: ['mini_boss_ice'],
  monster_demon_lord: ['boss_red'],
  monster_true_boss: ['true_boss'],
  demon_lord: ['boss_red'],
  true_boss: ['true_boss'],
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`讀取檔案 ${file.name} 失敗`));
    reader.readAsDataURL(file);
  });
}

function loadSingleImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (img.complete && img.naturalWidth > 0) {
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function readLocalOverrides(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_OVERRIDE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLocalOverrides(overrides: Record<string, string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_OVERRIDE_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore quota errors
  }
}

const PENDING_GITHUB_KEYS_STORAGE_KEY = 'magic_tower_pending_github_keys_v1';
const PENDING_LOCALHOST_KEYS_STORAGE_KEY = 'magic_tower_pending_localhost_keys_v1';
const PENDING_LOCALHOST_DELETES_STORAGE_KEY = 'magic_tower_pending_localhost_deletes_v1';

export interface AssetSyncStatus {
  pendingLocalhostCount: number;
  pendingGithubCount: number;
  localhostSaved: boolean;
  githubUploaded: boolean;
}

const ASSET_LABEL_MAP: Record<string, string> = Object.fromEntries(
  ASSET_CATALOG.map((item) => [item.key, item.label]),
);

function readKeySet(storageKey: string): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeKeySet(storageKey: string, keys: Iterable<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(storageKey, JSON.stringify(Array.from(keys)));
  } catch {
    // Ignore storage errors
  }
}

class AssetManagerImpl {
  private images = new Map<string, HTMLImageElement | null>();
  private pendingLocalhostUploads = new Map<string, PendingGithubAsset>();
  private pendingLocalhostDeletes = new Set<string>();
  private pendingGithubUploads = new Map<string, PendingGithubAsset>();
  private loaded = false;
  private listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  private syncPendingKeysStorage(): void {
    writeKeySet(PENDING_GITHUB_KEYS_STORAGE_KEY, this.pendingGithubUploads.keys());
    writeKeySet(PENDING_LOCALHOST_KEYS_STORAGE_KEY, this.pendingLocalhostUploads.keys());
    writeKeySet(PENDING_LOCALHOST_DELETES_STORAGE_KEY, this.pendingLocalhostDeletes);
  }

  /**
   * 非同步預載所有設定的 PNG 圖片：
   * 單張圖片若尚未放入（觸發 onerror），將該鍵值標記為 null 並正常 resolve，
   * 絕不 reject，確保遊戲初始化永遠順利啟動。
   */
  async loadAllAssets(
    customPaths: Record<string, string> = ASSET_PATHS,
  ): Promise<Record<string, HTMLImageElement | null>> {
    if (typeof Image === 'undefined') {
      this.loaded = true;
      return {};
    }

    const localOverrides = readLocalOverrides();
    const savedPendingGithubKeys = readKeySet(PENDING_GITHUB_KEYS_STORAGE_KEY);
    const savedPendingLocalKeys = readKeySet(PENDING_LOCALHOST_KEYS_STORAGE_KEY);
    const savedPendingDeletes = readKeySet(PENDING_LOCALHOST_DELETES_STORAGE_KEY);
    const entries = Object.entries(customPaths);

    const baseUrl = import.meta.env.BASE_URL ?? '/';
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

    this.pendingLocalhostUploads.clear();
    this.pendingLocalhostDeletes.clear();
    this.pendingGithubUploads.clear();

    await Promise.all(
      entries.map(async ([key, relativePath]) => {
        const cleanRel = relativePath.replace(/^\/+/, '');
        const normalizedUrl = `${cleanBase}${cleanRel}`;

        if (savedPendingDeletes.has(key)) {
          this.pendingLocalhostDeletes.add(key);
          this.images.set(key, null);
          return;
        }

        let img: HTMLImageElement | null = null;
        const hasPendingOverride =
          (savedPendingGithubKeys.has(key) || savedPendingLocalKeys.has(key)) &&
          Boolean(localOverrides[key]);

        // 若使用者剛在瀏覽器選擇了尚未保存至 Localhost 或尚未推送至 GitHub 的新圖片，優先顯示該新圖
        if (hasPendingOverride) {
          img = await loadSingleImage(localOverrides[key]);
          if (img) {
            const payload: PendingGithubAsset = {
              key,
              label: ASSET_LABEL_MAP[key] ?? key,
              relativePath,
              dataUrl: localOverrides[key],
            };
            if (savedPendingLocalKeys.has(key)) {
              this.pendingLocalhostUploads.set(key, payload);
            }
            if (savedPendingGithubKeys.has(key)) {
              this.pendingGithubUploads.set(key, payload);
            }
          }
        }
        if (!img) {
          img = await loadSingleImage(normalizedUrl);
        }
        if (!img && localOverrides[key]) {
          img = await loadSingleImage(localOverrides[key]);
        }
        this.images.set(key, img);
      }),
    );

    this.loaded = true;
    this.syncPendingKeysStorage();
    this.notify();

    const snapshot: Record<string, HTMLImageElement | null> = {};
    for (const [k, v] of this.images.entries()) {
      snapshot[k] = v;
    }
    return snapshot;
  }

  /**
   * 依檔名自動推斷對應的素材鍵值（例如 "Hero.png" -> "hero", "slime_green.png" -> "slime_green"）
   */
  matchKeyByFilename(filename: string): string | null {
    const base = filename
      .replace(/\.[^.]+$/, '')
      .trim()
      .toLowerCase();
    if (ASSET_PATHS[base]) return base;
    for (const [alias, targets] of Object.entries(KEY_ALIASES)) {
      if (alias.toLowerCase() === base && targets[0] && ASSET_PATHS[targets[0]]) {
        return targets[0];
      }
    }
    return null;
  }

  /**
   * 選取單張圖片至指定素材鍵值：
   * - 立即在瀏覽器預覽套用（暫存於記憶體與 LocalStorage）
   * - 標記為「未保存（Localhost）」與「未上傳（GitHub）」，與專案本身保存狀態完全獨立
   * - 需點擊「保存至 Localhost」才會寫入 assets/images/...；點擊「上傳至 GitHub」才會推送至倉庫
   */
  async uploadAsset(
    key: string,
    file: File,
  ): Promise<{ ok: boolean; persistedToDisk: boolean; message: string }> {
    const relativePath = ASSET_PATHS[key];
    if (!relativePath) {
      return { ok: false, persistedToDisk: false, message: `未知的素材鍵值：${key}` };
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const loadedImg = await loadSingleImage(dataUrl);
      if (!loadedImg) {
        return { ok: false, persistedToDisk: false, message: '無法解析圖片內容，請確認檔案格式' };
      }

      const overrides = readLocalOverrides();
      overrides[key] = dataUrl;
      writeLocalOverrides(overrides);

      const payload: PendingGithubAsset = {
        key,
        label: ASSET_LABEL_MAP[key] ?? key,
        relativePath,
        dataUrl,
      };
      this.pendingLocalhostDeletes.delete(key);
      this.pendingLocalhostUploads.set(key, payload);
      this.pendingGithubUploads.set(key, payload);
      this.images.set(key, loadedImg);
      this.syncPendingKeysStorage();
      this.notify();

      return {
        ok: true,
        persistedToDisk: false,
        message: `已即時預覽套用 ${relativePath}（狀態：未保存至 Localhost / 未上傳至 GitHub）。`,
      };
    } catch (err) {
      return {
        ok: false,
        persistedToDisk: false,
        message: err instanceof Error ? err.message : '讀取圖片失敗',
      };
    }
  }

  /**
   * 將所有待保存的圖片變更（新增／覆寫／移除）寫入 Localhost 磁碟（assets/images/...）
   */
  async savePendingToLocalhost(): Promise<{
    ok: boolean;
    savedCount: number;
    deletedCount: number;
    failedCount: number;
    message: string;
  }> {
    const uploadEntries = Array.from(this.pendingLocalhostUploads.values());
    const deleteKeys = Array.from(this.pendingLocalhostDeletes.values());
    if (uploadEntries.length === 0 && deleteKeys.length === 0) {
      return {
        ok: true,
        savedCount: 0,
        deletedCount: 0,
        failedCount: 0,
        message: '所有圖片素材皆已保存至 Localhost。',
      };
    }

    let savedCount = 0;
    let deletedCount = 0;
    let failedCount = 0;
    const overrides = readLocalOverrides();
    let overridesChanged = false;

    for (const item of uploadEntries) {
      try {
        const res = await fetch('/api/assets/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ relativePath: item.relativePath, dataUrl: item.dataUrl }),
        });
        if (!res.ok) {
          failedCount++;
          continue;
        }
        const json = (await res.json()) as { ok?: boolean };
        if (!json.ok) {
          failedCount++;
          continue;
        }
        this.pendingLocalhostUploads.delete(item.key);
        savedCount++;

        // 若該圖片已無待上傳 GitHub，可移除 localStorage 暫存以節省空間
        if (!this.pendingGithubUploads.has(item.key) && overrides[item.key]) {
          delete overrides[item.key];
          overridesChanged = true;
        }
      } catch {
        failedCount++;
      }
    }

    for (const key of deleteKeys) {
      const relativePath = ASSET_PATHS[key];
      if (!relativePath) {
        this.pendingLocalhostDeletes.delete(key);
        continue;
      }
      try {
        const res = await fetch('/api/assets/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ relativePath }),
        });
        if (res.ok) {
          this.pendingLocalhostDeletes.delete(key);
          deletedCount++;
        } else {
          failedCount++;
        }
      } catch {
        failedCount++;
      }
    }

    if (overridesChanged) {
      writeLocalOverrides(overrides);
    }
    this.syncPendingKeysStorage();
    this.notify();

    if (failedCount === 0) {
      const parts: string[] = [];
      if (savedCount > 0) parts.push(`寫入 ${savedCount} 張`);
      if (deletedCount > 0) parts.push(`移除 ${deletedCount} 張`);
      return {
        ok: true,
        savedCount,
        deletedCount,
        failedCount: 0,
        message: `圖片素材已保存至 Localhost（${parts.join('、')}）！`,
      };
    }

    return {
      ok: false,
      savedCount,
      deletedCount,
      failedCount,
      message:
        savedCount > 0 || deletedCount > 0
          ? `部分圖片已保存（成功 ${savedCount + deletedCount}，失敗 ${failedCount}），未完成項目仍保留於瀏覽器暫存。`
          : '目前無法連線至 Localhost 伺服器（線上版環境），圖片變更仍暫存於瀏覽器本機。',
    };
  }

  /**
   * 標記移除已套用的外部圖片並立刻退回內建程式化像素繪製（需按「保存至 Localhost」才會刪除磁碟檔）
   */
  async removeAsset(key: string): Promise<{ ok: boolean }> {
    const relativePath = ASSET_PATHS[key];
    if (!relativePath) return { ok: false };

    const wasLoaded = this.images.get(key) !== null && this.images.get(key) !== undefined;
    const wasOnlyStagedLocally = this.pendingLocalhostUploads.has(key);

    const overrides = readLocalOverrides();
    if (overrides[key]) {
      delete overrides[key];
      writeLocalOverrides(overrides);
    }

    this.pendingLocalhostUploads.delete(key);
    this.pendingGithubUploads.delete(key);
    if (wasLoaded && !wasOnlyStagedLocally) {
      this.pendingLocalhostDeletes.add(key);
    }

    this.images.set(key, null);
    this.syncPendingKeysStorage();
    this.notify();
    return { ok: true };
  }

  getPendingGithubUploads(): PendingGithubAsset[] {
    return Array.from(this.pendingGithubUploads.values());
  }

  getPendingGithubCount(): number {
    return this.pendingGithubUploads.size;
  }

  getPendingLocalhostCount(): number {
    return this.pendingLocalhostUploads.size + this.pendingLocalhostDeletes.size;
  }

  isPendingGithub(key: string): boolean {
    return this.pendingGithubUploads.has(key);
  }

  isPendingLocalhost(key: string): boolean {
    return this.pendingLocalhostUploads.has(key) || this.pendingLocalhostDeletes.has(key);
  }

  getSyncStatus(): AssetSyncStatus {
    const pendingLocalhostCount = this.getPendingLocalhostCount();
    const pendingGithubCount = this.getPendingGithubCount();
    return {
      pendingLocalhostCount,
      pendingGithubCount,
      localhostSaved: pendingLocalhostCount === 0,
      githubUploaded: pendingGithubCount === 0,
    };
  }

  markGithubSynced(keys?: string[]): void {
    const overrides = readLocalOverrides();
    let overridesChanged = false;
    const syncedKeys = keys ?? Array.from(this.pendingGithubUploads.keys());
    for (const k of syncedKeys) {
      this.pendingGithubUploads.delete(k);
      if (!this.pendingLocalhostUploads.has(k) && overrides[k]) {
        delete overrides[k];
        overridesChanged = true;
      }
    }
    if (overridesChanged) {
      writeLocalOverrides(overrides);
    }
    this.syncPendingKeysStorage();
    this.notify();
  }

  /**
   * 取得已成功載入且有效的 Image 物件；
   * 若圖片尚未載入或檔案不存在，回傳 null 以觸發安全降級繪製。
   */
  getImage(key: string): HTMLImageElement | null {
    const candidates = [key, ...(KEY_ALIASES[key] ?? [])];
    for (const candidate of candidates) {
      const img = this.images.get(candidate);
      if (img && img.complete && img.naturalWidth > 0) {
        return img;
      }
    }
    return null;
  }

  hasDirectImage(key: string): boolean {
    const img = this.images.get(key);
    return Boolean(img && img.complete && img.naturalWidth > 0);
  }

  getImageUrl(key: string): string | null {
    const img = this.getImage(key);
    return img ? img.src : null;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  getStats(): { loadedCount: number; totalCount: number } {
    let loadedCount = 0;
    for (const img of this.images.values()) {
      if (img && img.complete && img.naturalWidth > 0) {
        loadedCount++;
      }
    }
    return {
      loadedCount,
      totalCount: Object.keys(ASSET_PATHS).length,
    };
  }
}

export const AssetManager = new AssetManagerImpl();
