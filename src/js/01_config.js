const CONFIG = (() => {
  const COURT_LEN = 28.65;
  const COURT_WID = 15.24;
  const HALF_LEN = COURT_LEN / 2; // 14.325
  const HALF_WID = COURT_WID / 2; // 7.62
  const RIM_X = 12.725;
  const RIM_Y = 3.05;
  const RIM_RADIUS = 0.2286;
  const RIM_TUBE = 0.012;
  const BALL_RADIUS = 0.12;
  const BACKBOARD_X = 13.105;
  const BACKBOARD_W = 1.83;
  const BACKBOARD_H = 1.07;
  const BACKBOARD_BOTTOM = 2.90;
  const KEY_WIDTH = 4.88;
  const FT_DIST_FROM_BASELINE = 5.80;
  const THREE_ARC_RADIUS = 7.24;
  const THREE_CORNER_Z = 6.71;
  const GRAVITY = 9.81;

  const DIFFICULTY = {
    rookie: { label: '新秀', aiShotAdj: -0.12, aiReaction: 0.45, aiStealAggro: 0.45, greenWidth: 0.16 },
    pro: { label: '职业', aiShotAdj: 0.0, aiReaction: 0.30, aiStealAggro: 0.70, greenWidth: 0.12 },
    allstar: { label: '全明星', aiShotAdj: 0.0, aiReaction: 0.20, aiStealAggro: 0.90, greenWidth: 0.09 },
    hof: { label: '名人堂', aiShotAdj: 0.05, aiReaction: 0.12, aiStealAggro: 1.15, greenWidth: 0.06 },
  };

  // 8 NBA teams with fictional rosters
  const TEAMS = [
    {
      id: 'LAL', city: 'Los Angeles', name: 'Lakers', zh: '洛杉矶湖人',
      primary: '#552583', secondary: '#FDB927', text: '#FDB927',
      roster: [
        { name: 'Marcus Reed', num: 1, pos: 'PG', height: 1.91, speed: 88, three: 82, mid: 85, inside: 84, dunk: 76, pass: 90, def: 78, steal: 80, block: 60, reb: 65, skin: 2, band: true },
        { name: 'Devon Brooks', num: 15, pos: 'SG', height: 1.96, speed: 84, three: 86, mid: 84, inside: 80, dunk: 74, pass: 80, def: 76, steal: 75, block: 62, reb: 68, skin: 1, band: false },
        { name: 'Julian Vance', num: 23, pos: 'SF', height: 2.06, speed: 83, three: 80, mid: 86, inside: 94, dunk: 92, pass: 89, def: 85, steal: 78, block: 79, reb: 84, skin: 3, band: true },
        { name: 'Caleb Mercer', num: 28, pos: 'PF', height: 2.05, speed: 77, three: 77, mid: 82, inside: 86, dunk: 85, pass: 70, def: 80, steal: 68, block: 76, reb: 82, skin: 2, band: false },
        { name: 'Anthony Cole', num: 3, pos: 'C', height: 2.11, speed: 75, three: 66, mid: 80, inside: 93, dunk: 90, pass: 72, def: 93, steal: 74, block: 95, reb: 94, skin: 3, band: false },
      ],
    },
    {
      id: 'BOS', city: 'Boston', name: 'Celtics', zh: '波士顿凯尔特人',
      primary: '#007A33', secondary: '#FFFFFF', text: '#FFFFFF',
      roster: [
        { name: 'Owen Carter', num: 4, pos: 'PG', height: 1.93, speed: 84, three: 83, mid: 82, inside: 80, dunk: 72, pass: 86, def: 92, steal: 88, block: 72, reb: 74, skin: 3, band: true },
        { name: 'Tyler Pierce', num: 9, pos: 'SG', height: 1.93, speed: 85, three: 85, mid: 81, inside: 79, dunk: 75, pass: 82, def: 89, steal: 84, block: 76, reb: 70, skin: 2, band: true },
        { name: 'Jaylen Cross', num: 7, pos: 'SF', height: 1.98, speed: 89, three: 81, mid: 85, inside: 89, dunk: 91, pass: 76, def: 84, steal: 80, block: 74, reb: 76, skin: 4, band: false },
        { name: 'Jayson Hale', num: 0, pos: 'PF', height: 2.03, speed: 84, three: 86, mid: 88, inside: 88, dunk: 88, pass: 83, def: 85, steal: 78, block: 77, reb: 85, skin: 2, band: false },
        { name: 'Kristian Novak', num: 8, pos: 'C', height: 2.18, speed: 69, three: 83, mid: 84, inside: 86, dunk: 82, pass: 71, def: 84, steal: 64, block: 90, reb: 84, skin: 0, band: false },
      ],
    },
    {
      id: 'GSW', city: 'Golden State', name: 'Warriors', zh: '金州勇士',
      primary: '#1D428A', secondary: '#FFC72C', text: '#FFC72C',
      roster: [
        { name: 'Seth Ward', num: 30, pos: 'PG', height: 1.88, speed: 88, three: 97, mid: 94, inside: 84, dunk: 64, pass: 89, def: 75, steal: 82, block: 54, reb: 68, skin: 1, band: false },
        { name: 'Brandon Price', num: 2, pos: 'SG', height: 1.93, speed: 83, three: 84, mid: 80, inside: 78, dunk: 70, pass: 80, def: 78, steal: 76, block: 60, reb: 72, skin: 1, band: false },
        { name: 'Andre Miles', num: 22, pos: 'SF', height: 2.01, speed: 86, three: 80, mid: 81, inside: 85, dunk: 88, pass: 74, def: 85, steal: 79, block: 76, reb: 77, skin: 3, band: true },
        { name: 'Jamar Shaw', num: 23, pos: 'PF', height: 1.98, speed: 78, three: 72, mid: 72, inside: 78, dunk: 74, pass: 88, def: 93, steal: 85, block: 84, reb: 84, skin: 4, band: false },
        { name: 'Kevon Grant', num: 5, pos: 'C', height: 2.08, speed: 68, three: 55, mid: 68, inside: 83, dunk: 78, pass: 73, def: 84, steal: 68, block: 82, reb: 91, skin: 3, band: false },
      ],
    },
    {
      id: 'CHI', city: 'Chicago', name: 'Bulls', zh: '芝加哥公牛',
      primary: '#CE1141', secondary: '#111111', text: '#FFFFFF',
      roster: [
        { name: 'Cole Bennett', num: 3, pos: 'PG', height: 1.96, speed: 84, three: 79, mid: 80, inside: 82, dunk: 74, pass: 88, def: 78, steal: 77, block: 65, reb: 78, skin: 0, band: false },
        { name: 'Coby Foster', num: 0, pos: 'SG', height: 1.96, speed: 87, three: 86, mid: 83, inside: 81, dunk: 78, pass: 81, def: 74, steal: 74, block: 58, reb: 67, skin: 2, band: true },
        { name: 'Zachary Dean', num: 8, pos: 'SF', height: 1.98, speed: 91, three: 85, mid: 84, inside: 88, dunk: 94, pass: 78, def: 75, steal: 75, block: 64, reb: 73, skin: 2, band: false },
        { name: 'Patrick Bell', num: 44, pos: 'PF', height: 2.03, speed: 79, three: 79, mid: 78, inside: 82, dunk: 84, pass: 70, def: 83, steal: 76, block: 78, reb: 80, skin: 3, band: false },
        { name: 'Nikola Kovac', num: 9, pos: 'C', height: 2.08, speed: 67, three: 76, mid: 84, inside: 88, dunk: 78, pass: 78, def: 77, steal: 66, block: 79, reb: 92, skin: 0, band: false },
      ],
    },
    {
      id: 'MIA', city: 'Miami', name: 'Heat', zh: '迈阿密热火',
      primary: '#98002E', secondary: '#111111', text: '#F9A01B',
      roster: [
        { name: 'Terry Logan', num: 2, pos: 'PG', height: 1.85, speed: 88, three: 83, mid: 82, inside: 80, dunk: 74, pass: 83, def: 76, steal: 79, block: 58, reb: 66, skin: 3, band: true },
        { name: 'Tyler Hart', num: 14, pos: 'SG', height: 1.96, speed: 83, three: 88, mid: 87, inside: 80, dunk: 70, pass: 81, def: 73, steal: 72, block: 56, reb: 71, skin: 0, band: false },
        { name: 'Jimmy Vance', num: 22, pos: 'SF', height: 2.01, speed: 82, three: 76, mid: 87, inside: 90, dunk: 86, pass: 85, def: 90, steal: 89, block: 73, reb: 80, skin: 3, band: true },
        { name: 'Nikola Jovic', num: 5, pos: 'PF', height: 2.08, speed: 76, three: 81, mid: 79, inside: 82, dunk: 79, pass: 76, def: 77, steal: 68, block: 74, reb: 80, skin: 0, band: false },
        { name: 'Bam Sterling', num: 13, pos: 'C', height: 2.06, speed: 80, three: 65, mid: 82, inside: 89, dunk: 90, pass: 81, def: 93, steal: 82, block: 88, reb: 92, skin: 4, band: false },
      ],
    },
    {
      id: 'NYK', city: 'New York', name: 'Knicks', zh: '纽约尼克斯',
      primary: '#006BB6', secondary: '#F58426', text: '#F58426',
      roster: [
        { name: 'Jalen Hayes', num: 11, pos: 'PG', height: 1.88, speed: 87, three: 86, mid: 91, inside: 88, dunk: 66, pass: 88, def: 76, steal: 77, block: 52, reb: 66, skin: 3, band: true },
        { name: 'Mikal Dawson', num: 25, pos: 'SG', height: 1.98, speed: 84, three: 84, mid: 85, inside: 82, dunk: 81, pass: 78, def: 89, steal: 84, block: 74, reb: 74, skin: 3, band: false },
        { name: 'OG Hunter', num: 8, pos: 'SF', height: 2.01, speed: 82, three: 82, mid: 78, inside: 84, dunk: 86, pass: 72, def: 94, steal: 87, block: 81, reb: 78, skin: 4, band: false },
        { name: 'Josh Mercer', num: 3, pos: 'PF', height: 1.93, speed: 85, three: 77, mid: 78, inside: 84, dunk: 82, pass: 80, def: 85, steal: 82, block: 68, reb: 89, skin: 2, band: true },
        { name: 'Karl Petrov', num: 32, pos: 'C', height: 2.13, speed: 72, three: 88, mid: 86, inside: 90, dunk: 84, pass: 78, def: 78, steal: 68, block: 82, reb: 93, skin: 2, band: false },
      ],
    },
    {
      id: 'MIL', city: 'Milwaukee', name: 'Bucks', zh: '密尔沃基雄鹿',
      primary: '#00471B', secondary: '#EEE1C6', text: '#EEE1C6',
      roster: [
        { name: 'Damian King', num: 0, pos: 'PG', height: 1.88, speed: 86, three: 91, mid: 88, inside: 84, dunk: 74, pass: 88, def: 71, steal: 75, block: 54, reb: 67, skin: 3, band: false },
        { name: 'Gary Reid', num: 5, pos: 'SG', height: 1.96, speed: 83, three: 85, mid: 81, inside: 77, dunk: 73, pass: 74, def: 78, steal: 81, block: 60, reb: 68, skin: 3, band: true },
        { name: 'Khris Lawson', num: 22, pos: 'SF', height: 2.01, speed: 77, three: 84, mid: 89, inside: 82, dunk: 75, pass: 83, def: 78, steal: 74, block: 64, reb: 75, skin: 3, band: false },
        { name: 'Giannis Costa', num: 34, pos: 'PF', height: 2.11, speed: 90, three: 65, mid: 76, inside: 97, dunk: 98, pass: 84, def: 91, steal: 80, block: 89, reb: 95, skin: 4, band: false },
        { name: 'Brook Miller', num: 11, pos: 'C', height: 2.16, speed: 63, three: 81, mid: 78, inside: 85, dunk: 79, pass: 70, def: 86, steal: 64, block: 94, reb: 82, skin: 1, band: false },
      ],
    },
    {
      id: 'PHX', city: 'Phoenix', name: 'Suns', zh: '菲尼克斯太阳',
      primary: '#1D1160', secondary: '#E56020', text: '#E56020',
      roster: [
        { name: 'Tyus Wright', num: 21, pos: 'PG', height: 1.85, speed: 85, three: 84, mid: 83, inside: 78, dunk: 60, pass: 91, def: 74, steal: 81, block: 52, reb: 64, skin: 2, band: false },
        { name: 'Devin Ross', num: 1, pos: 'SG', height: 1.98, speed: 86, three: 87, mid: 93, inside: 86, dunk: 82, pass: 86, def: 76, steal: 75, block: 62, reb: 71, skin: 2, band: true },
        { name: 'Bradley Nash', num: 3, pos: 'SF', height: 1.93, speed: 85, three: 85, mid: 87, inside: 84, dunk: 79, pass: 81, def: 75, steal: 76, block: 60, reb: 70, skin: 2, band: false },
        { name: 'Kevin Burke', num: 35, pos: 'PF', height: 2.11, speed: 81, three: 89, mid: 96, inside: 89, dunk: 85, pass: 82, def: 83, steal: 74, block: 85, reb: 84, skin: 3, band: false },
        { name: 'Jusuf Novak', num: 20, pos: 'C', height: 2.13, speed: 65, three: 64, mid: 76, inside: 86, dunk: 78, pass: 79, def: 80, steal: 68, block: 83, reb: 93, skin: 0, band: false },
      ],
    },
  ];

  // Compute OVR, derived appearance traits, and team aggregate ratings
  const HAIR_STYLES = ['buzz', 'short', 'afro', 'bald', 'braids', 'hightop'];
  const BULK_MAP = { C: 1.12, PF: 1.06, SF: 1.0, SG: 0.96, PG: 0.94 };
  for (const t of TEAMS) {
    let off = 0, def = 0, spd = 0, ovrSum = 0;
    for (const p of t.roster) {
      p.ovr = Math.round(
        (p.speed + p.three * 0.9 + p.mid * 0.9 + p.inside + p.dunk * 0.7 + p.pass * 0.8 + p.def + p.reb * 0.8) / 7.1
      );
      p.hair = HAIR_STYLES[(p.num * 7 + p.skin) % 6];
      p.beard = (p.num % 3 === 0);
      p.bulk = BULK_MAP[p.pos] || 1.0;
      off += (p.three + p.mid + p.inside + p.pass) / 4;
      def += (p.def + p.steal + p.block + p.reb) / 4;
      spd += p.speed;
      ovrSum += p.ovr;
    }
    t.offense = Math.round(off / t.roster.length);
    t.defense = Math.round(def / t.roster.length);
    t.pace = Math.round(spd / t.roster.length);
    t.ovr = Math.round(ovrSum / t.roster.length);
  }

  const STORAGE_KEY = 'hoops_legends_settings_v1';
  const defaultSettings = {
    difficulty: 'pro',
    quarterMin: 2,
    camera: 'broadcast',
    quality: 'high',
    volume: 0.7,
    replayMode: 'all',
  };

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.autoReplay === false && !parsed.replayMode) {
          parsed.replayMode = 'off';
        }
        delete parsed.autoReplay;
        return { ...defaultSettings, ...parsed };
      }
    } catch (_) {}
    return { ...defaultSettings };
  }

  function saveSettings(s) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch (_) {}
  }

  const settings = loadSettings();

  return {
    COURT_LEN, COURT_WID, HALF_LEN, HALF_WID,
    RIM_X, RIM_Y, RIM_RADIUS, RIM_TUBE, BALL_RADIUS,
    BACKBOARD_X, BACKBOARD_W, BACKBOARD_H, BACKBOARD_BOTTOM,
    KEY_WIDTH, FT_DIST_FROM_BASELINE, THREE_ARC_RADIUS, THREE_CORNER_Z,
    GRAVITY, DIFFICULTY, TEAMS, settings, saveSettings,
  };
})();
