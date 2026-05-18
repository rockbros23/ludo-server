/**
 * 500+ Realistic Indian names for ghost/bot players.
 * Mix of Hindi, English, and gaming-style usernames.
 */
const GHOST_NAMES = [
  // Male names with gaming flair
  'ArjunKing_99', 'RahulPro_X', 'ViratBoss_18', 'RohanStrike', 'AmanViper',
  'KaranElite', 'DevRoyal', 'AkashThunder', 'SureshMaster', 'PradeepAce',
  'NikhilStorm', 'VarunBlaze', 'AnkitWarrior', 'SahilSniper', 'RajeshKing',
  'ManishPower', 'DineshRush', 'VikasLegend', 'GauravHero', 'PankajBeast',
  'SunilFlash', 'AjayChamp', 'VijayRoar', 'RakeshStar', 'MukeshBolt',
  'SanjayNinja', 'DeepaKnight', 'HarshFury', 'YashRocket', 'OmPhalanx',
  'AdityaBlitz', 'ShivamReaper', 'KrishnaWolf', 'RamFalcon', 'LuckyDragon',
  'RishabhTank', 'AbhiShield', 'TusharIce', 'ChiragFlame', 'DhruvatStone',
  'PritamSword', 'SiddharthAx', 'NavneetArrow', 'AniketHawk', 'BhaveshRam',
  'ChetanRage', 'DakshClaw', 'EkanshVenom', 'FarhanEdge', 'GopalCrush',

  // Female names with gaming flair
  'PriyaQueen_7', 'AnanyaStar', 'SnehaBlaze', 'PoojaDiva', 'NehaPower',
  'KavitaStorm', 'DivyaRose', 'MeghnaFrost', 'RiyaSpirit', 'SwatiArrow',
  'AnjaliDawn', 'ShrutiVibe', 'PallaviGrace', 'MonicaBolt', 'NidhiSpark',
  'TanviFlare', 'IshitaGlow', 'SakshiWave', 'VidyaPhoenix', 'RashmiFire',
  'AditiRaven', 'BhavnaShine', 'ChandniMoon', 'DeeptiLight', 'EshaBreeze',
  'GeetaForce', 'HemaGold', 'InduSilver', 'JyotiFlash', 'KaminiStrike',

  // Short gaming tags
  'xD_Killer', 'Pro_Ludo_X', 'DiceGod_777', 'LudoMafia', 'TokenKing',
  'RollMaster', 'BoardBoss', 'GameChanger', 'SixOnSix', 'LuckyRoll',
  'CrownHunter', 'DiceDevil', 'LudoSniper', 'TokenTerror', 'BoardBully',
  'DiceKing_01', 'RollRider', 'LudoLion', 'TokenTiger', 'GameGuru99',
  'ChessNotLudo', 'EpicRoller', 'SafeZoneKing', 'HomeLane_Pro', 'BaseBreaker',
  'CaptureKing', 'SixStar', 'DiceNinja_X', 'RoyalPlayer', 'EliteGamer',
  'ProStriker', 'LudoLegend', 'BoardMaster', 'TokenChaser', 'DiceDemon',
  'RollRoyale', 'GameWarden', 'StrategyKing', 'MoveMarker', 'PathFinder',

  // Mixed style
  'Arjun_2006', 'Rahul_gamer', 'Virat_fan18', 'Rohit_45', 'Dhoni_7',
  'Sachin_10', 'Kohli_run', 'KL_Rahul_1', 'Bumrah_93', 'Jadeja_8',
  'Rishabh_P', 'Hardik_33', 'Shami_11', 'Siraj_13', 'Ashwin_99',
  'Mumbai_Boy', 'Delhi_ka', 'Pune_Tiger', 'Jaipur_King', 'Lucknow_Pro',
  'Chennai_SK', 'Kolkata_KR', 'Hyderabad_X', 'Bangalore_7', 'Ahmedabad_1',
  'Gamer_Bhai', 'Pro_Player_X', 'Noob_Slayer', 'Bot_Killer', 'AFK_King',
  'GG_EZ_Ludo', 'GGWP_Pro', 'Clutch_God', 'One_Tap_King', 'Head_Shot',

  // Numbers style
  'Player_4521', 'Gamer_8834', 'User_7712', 'Ludo_3345', 'Royal_9901',
  'Pro_1234', 'Elite_5678', 'Master_9012', 'Legend_3456', 'King_7890',
  'Star_2345', 'Boss_6789', 'Hero_0123', 'Ace_4567', 'Champ_8901',
  'Warrior_2222', 'Knight_3333', 'Rook_4444', 'Bishop_5555', 'Pawn_6666',

  // More Indian names
  'Aarav_Storm', 'Advait_Pro', 'Aryan_King', 'Atharv_X', 'Ayush_Fire',
  'Darsh_Ice', 'Dhairya_7', 'Eshan_99', 'Hrithik_Star', 'Ishaan_Bolt',
  'Jai_Victory', 'Kabir_Soul', 'Laksh_Light', 'Mohit_Power', 'Naman_Grace',
  'Ojas_Energy', 'Parth_Arrow', 'Reyansh_Sun', 'Sarthak_True', 'Tejas_Bright',
  'Utkarsh_Rise', 'Vedant_Know', 'Wrik_Strong', 'Yug_Era', 'Zain_Beauty',
  'Aadhya_Queen', 'Anvi_Grace', 'Avni_Earth', 'Diya_Lamp', 'Gauri_Fair',
  'Ira_Watch', 'Kiara_Dark', 'Myra_Sweet', 'Navya_New', 'Pihu_Coo',
  'Riya_Flow', 'Saanvi_Sun', 'Tara_Star', 'Uma_Light', 'Vanya_Forest',
  'Shanky_Pro', 'Bunty_King', 'Chintu_Star', 'Guddu_Boss', 'Pappu_Pass',
  'Bablu_Ace', 'Monu_Fire', 'Sonu_Gold', 'Golu_Round', 'Raju_Lucky',

  // Competitive tags  
  'TopG_Ludo', 'Sigma_Roll', 'Alpha_Dice', 'Beta_Token', 'Omega_Move',
  'NoMercy_X', 'NoLuck_Pro', 'AllSkill_7', 'PureTalent', 'BornWinner',
  'NeverLose', 'AlwaysWin', 'TryHard_99', 'Sweat_Lord', 'Grind_King',
  'Rank1_Soon', 'Top100_Pro', 'LeaderBrd', 'Season_MVP', 'Grand_Final',

  // Extra batch
  'Avinash_Dev', 'Brijesh_Mod', 'Chandan_Ops', 'Deepak_Fix', 'Eklavya_Aim',
  'Faiz_Hope', 'Girish_Joy', 'Hemant_Calm', 'Ishan_Mind', 'Jagdish_Soul',
  'Kamal_Bloom', 'Lalit_Art', 'Mayank_Peak', 'Naresh_Core', 'Om_Peace',
  'Piyush_Love', 'Qasim_Fate', 'Ravi_Sun', 'Sameer_Sky', 'Tarun_Youth',
  'Umesh_Lord', 'Vinod_Wine', 'Wasim_Charm', 'Xavier_Cross', 'Yogesh_Join',
  'Zubin_Music', 'AdiKing_01', 'BossMan_77', 'CoolDude_X', 'DarkLord_9',
  'EvilKing_3', 'FireBall_8', 'GhostRider', 'HellBoy_11', 'IronMan_X',
  'JokerFace_5', 'KillerBee_2', 'LionHeart', 'MadMax_666', 'NightOwl_4',
];

// Personalities for AI behavior
const GHOST_PERSONALITIES = ['AGGRESSIVE', 'DEFENSIVE', 'BALANCED', 'SPEEDSTER'];

// Avatar seeds for diverse look
const GHOST_AVATAR_SEEDS = [
  'Felix', 'Aneka', 'Charlie', 'Molly', 'Jack', 'Scooter', 'Loki',
  'Tinkerbell', 'Bandit', 'Bella', 'Max', 'Luna', 'Milo', 'Coco',
  'Bear', 'Buddy', 'Lucy', 'Daisy', 'Rocky', 'Sadie', 'Tucker',
  'Maggie', 'Oscar', 'Sophie', 'Duke', 'Zoey', 'Zeus', 'Stella',
  'Cooper', 'Penny', 'Buster', 'Rosie', 'Murphy', 'Gracie', 'Jake',
  'Abby', 'Bruno', 'Chloe', 'Sam', 'Lily', 'Diesel', 'Roxy',
  'Hunter', 'Misty', 'Thor', 'Nala', 'Rex', 'Piper', 'Ace', 'Ruby',
];

// Skins that ghosts can "own"
const GHOST_SKINS = {
  tokens: ['classic', 'inferno', 'cyber', 'ocean', 'tiger', 'void', 'storm'],
  dice: ['standard', 'inferno', 'cyber', 'storm', 'ocean', 'tiger', 'void'],
  covers: ['standard', 'gold', 'neon', 'fire'],
};

function generateGhostProfile() {
  const name = GHOST_NAMES[Math.floor(Math.random() * GHOST_NAMES.length)];
  const personality = GHOST_PERSONALITIES[Math.floor(Math.random() * GHOST_PERSONALITIES.length)];
  const avatarSeed = GHOST_AVATAR_SEEDS[Math.floor(Math.random() * GHOST_AVATAR_SEEDS.length)];
  const level = 3 + Math.floor(Math.random() * 22);  // Level 3-25
  const gamesPlayed = 20 + Math.floor(Math.random() * 300);
  const winRate = 25 + Math.random() * 30;  // 25-55%
  const gamesWon = Math.floor(gamesPlayed * (winRate / 100));

  return {
    username: name + '_' + Math.floor(Math.random() * 100),
    email: `ghost_${Date.now()}_${Math.random().toString(36).slice(2)}@ghost.internal`,
    passwordHash: 'GHOST_NO_LOGIN',
    isGhost: true,
    avatar: {
      seed: avatarSeed,
      frame: Math.random() > 0.6 ? 'gold' : 'none',
    },
    level,
    xp: level * 500 + Math.floor(Math.random() * 500),
    stats: {
      gamesPlayed,
      gamesWon,
      winRate: parseFloat(winRate.toFixed(1)),
      totalEarnings: gamesWon * (200 + Math.floor(Math.random() * 1000)),
      currentStreak: Math.floor(Math.random() * 5),
      bestStreak: 2 + Math.floor(Math.random() * 10),
      capturesMade: Math.floor(gamesPlayed * 1.5),
      tokensHomed: gamesWon * 3 + Math.floor(Math.random() * 20),
    },
    equippedSkins: {
      token: GHOST_SKINS.tokens[Math.floor(Math.random() * GHOST_SKINS.tokens.length)],
      dice: GHOST_SKINS.dice[Math.floor(Math.random() * GHOST_SKINS.dice.length)],
      cover: GHOST_SKINS.covers[Math.floor(Math.random() * GHOST_SKINS.covers.length)],
    },
    personality,
    isOnline: true,
    lastSeen: new Date(),
  };
}

module.exports = { GHOST_NAMES, GHOST_PERSONALITIES, GHOST_AVATAR_SEEDS, generateGhostProfile };
