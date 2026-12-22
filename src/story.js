// 剧情战役「血路」：5 章 21 关。每关 = 过场对白 + 一种任务玩法 + 途中无线电 + 收尾对白。
// 对白行：{ w 角色, t 台词, p 站姿 }；{ cap 旁白 }；{ ask 选项 }。

export const NAMES = {
  YE: '阿野', NAN: '陈南', ZHOU: '老周', NATASHA: '沈鸢', BIFF: '铁墩', VIPER: '青鳞', 'RUDE BOY': '刺头', SLATER: '老莱', LUCKY: '幸运仔', IKIRA: '霜见',
  ROXY: '洛克茜', KAIA: '凯娅', AXEL: '白胡子', DEX: '德克斯', TANK: '坦克', COP: '雷蒙警长', KING: '金先生', NULL: '无面人', 警察: '警察',
};

export const TYPE_INFO = {
  race: { name: '竞速', icon: '🏁' }, duel: { name: '单挑', icon: '⚔' }, takedown: { name: '清场', icon: '👊' }, boss: { name: '头目战', icon: '💀' }, escape: { name: '逃亡', icon: '🚨' },
  bomb: { name: '炸弹时速', icon: '💣' }, delivery: { name: '限时快递', icon: '📦' }, heist: { name: '劫车', icon: '🚚' }, disaster: { name: '天灾', icon: '🌪' }, smash: { name: '毁车', icon: '🔨' },
};

export const PROLOGUE = [
  { cap: '一年前。血路杯总决赛。雪峰隘口。', shot: 'wide', cast: ['NAN'] },
  { cap: '我哥陈南，五届冠军，在最后一个弯道连人带车冲出了护栏。', shot: 'low' },
  { cap: '警察说是意外。赛会说是命。没人找到他的尸体。', shot: 'high' },
  { cap: '昨天夜里，有人把他的手套塞进了我家信箱。', shot: 'close' },
  { cap: '掌心里，用血写着一个字：「查」。', shot: 'close' },
];

export const CHAPTERS = [
  { name: '第一章 · 旧账', sub: '麦田公路', theme: 0, desc: '你骑上哥哥留下的旧车，回到他起步的那条乡道。' },
  { name: '第二章 · 红隼', sub: '黄昏海岸', theme: 1, desc: '封口费是从海边汇出来的。那里有一个女人，恨他，也爱他。' },
  { name: '第三章 · 响尾蛇', sub: '死亡峡谷', theme: 2, desc: '沙漠里跑着没有牌照的货车，和一个不怕死的帮派。' },
  { name: '第四章 · 警徽', sub: '霓虹雨夜', theme: 3, desc: '真正动手的人，胸前别着警徽。' },
  { name: '第五章 · 血路杯', sub: '雪峰隘口', theme: 4, desc: '一切开始的地方。这一次，你在赛道上。' },
];

export const MISSIONS = [
  // ------------------------------------------------------------ 第一章
  {
    id: '1-1', ch: 0, name: '回来的人', type: 'race', theme: 0, level: 1, len: 3600, rank: 3, rivals: ['SLATER', 'DEX', 'KAIA', 'RUDE BOY', 'TANK'], money: 600,
    goal: '在 5 名对手中冲进前三',
    pre: [
      { w: 'ZHOU', t: '发动机我大修了三遍。你哥骑它拿过第一个冠军，现在它归你了。', p: 'cross' },
      { w: 'YE', t: '我不要冠军。我只想找到那晚在场的人。' },
      { w: 'ZHOU', t: '一个德行。听好：那帮人只跟赢家说话。先跑进前三，才有人肯拿正眼看你。', p: 'point' },
      { w: 'YE', t: '他们会动手吗？' },
      { w: 'ZHOU', t: '孩子，这里的规矩就一条——没有规矩。谁靠过来，就给谁一拳。', p: 'fist' },
    ],
    mid: [{ at: 0.06, w: 'ZHOU', t: '有人贴上来了！空格出拳，方向决定打哪边。' }, { at: 0.25, w: 'ZHOU', t: '跟在别人屁股后面吃尾流，Shift 喷氮气，超他！' }, { at: 0.5, w: 'SLATER', t: '这车……是陈南的？！' }, { at: 0.75, w: 'ZHOU', t: 'X 键踢腿。把他们踹进沟里去！' }],
    post: [
      { w: 'SLATER', t: '好家伙，真是陈南的弟弟。你俩出拳的架势一模一样。', p: 'hips' },
      { w: 'YE', t: '那晚你也在。' },
      { w: 'SLATER', t: '我在，但我什么都没看见。真的。不过我知道谁看见了——铁墩。他那年突然换了辆新车。', p: 'cross' },
    ],
  },
  {
    id: '1-2', ch: 0, name: '老周的快件', type: 'delivery', theme: 0, variant: 'dusk', level: 1, len: 3800, time: 34, bonus: 17, money: 700,
    goal: '在倒计时归零前穿过所有检查点',
    pre: [
      { w: 'ZHOU', t: '想见铁墩，得先进得了他的酒吧。门口那帮人缺一批刹车片，天黑前要。', p: 'hips' },
      { w: 'YE', t: '你让我送快递？' },
      { w: 'ZHOU', t: '我让你送敲门砖。每个路口都有人给你掐表，晚一秒，这单就黄了。', p: 'point' },
    ],
    mid: [{ at: 0.3, w: 'ZHOU', t: '贴着对面来的车过去，能攒氮气！吓人是吓人了点。' }, { at: 0.7, w: 'ZHOU', t: '看见飞坡别松油门。飞起来按住刹车就是后空翻，落地前记得松手！' }],
    post: [{ w: 'RUDE BOY', t: '刹车片？我们从来不用刹车。不过你跑得挺快嘛，小快递。', p: 'cross' }, { w: 'RUDE BOY', t: '想见铁墩？先过我这关。明天，带上你的牙。', p: 'point' }],
  },
  {
    id: '1-3', ch: 0, name: '带上你的牙', type: 'takedown', theme: 0, variant: 'storm', level: 1, len: 8600, count: 5, time: 130, rivals: ['RUDE BOY', 'TANK', 'DEX', 'KAIA'], money: 900, weapon: 7,
    goal: '在时限内击倒 5 名车手',
    pre: [
      { w: 'RUDE BOY', t: '规则很简单。你一个，我们四个。倒下的人爬起来继续打，直到你服为止。', p: 'fist' },
      { w: 'YE', t: '那要是你们先服呢？' },
      { w: 'RUDE BOY', t: '哈！兄弟们，他会讲笑话！', p: 'hips' },
    ],
    mid: [{ at: 0.05, w: 'ZHOU', t: '看他们头顶！冒感叹号就是要出手，抢在前面打，能把武器夺过来！' }, { at: 0.3, w: 'ZHOU', t: '怒气满了就按 Q。让他们看看什么叫暴走。' }, { at: 0.6, w: 'RUDE BOY', t: '你、你是疯狗吗？！' }],
    post: [{ w: 'RUDE BOY', t: '行，行！我服！这口锅送你，我奶奶的，砸人特别响。', p: 'hips' }, { w: 'RUDE BOY', t: '铁墩明早会从谷仓那边过。小心他的球棒，他真的会往头上招呼。' }],
  },
  {
    id: '1-4', ch: 0, name: '碎骨者', type: 'boss', theme: 0, variant: 'dawn', level: 1, len: 9000, boss: 'BIFF', bossW: 3, bossHp: 3, moves: ['ram', 'heavy'], rivals: ['TANK'], money: 1500, weapon: 3,
    goal: '击倒铁墩 3 次',
    pre: [
      { w: 'BIFF', t: '陈南的弟弟？哈哈哈！你比他矮。', p: 'weapon' },
      { w: 'YE', t: '你那年换的新车，谁付的钱？' },
      { w: 'BIFF', t: '铁墩不喜欢问题。铁墩喜欢砸东西。', p: 'fist' },
    ],
    mid: [{ at: 0.04, w: 'ZHOU', t: '这大块头身上发红光就是要撞过来，赶紧闪开！' }, { at: 0.2, w: 'BIFF', t: '站住让我砸一下！就一下！' }],
    phase: ['嗷！你惹毛铁墩了！', '铁墩……看见星星了……'],
    post: [
      { w: 'BIFF', t: '够了够了……你打人比你哥还狠。', p: 'idle' },
      { w: 'BIFF', t: '有人给了我五万块，让我堵死他的退路。我以为只是要赢比赛，我不知道他们要他的命！', p: 'hips' },
      { w: 'YE', t: '谁给的钱？' },
      { w: 'BIFF', t: '钱从海边汇来的。去找红隼。那晚她也在，就在你哥身后。' },
    ],
  },
  // ------------------------------------------------------------ 第二章
  {
    id: '2-1', ch: 1, name: '海风', type: 'race', theme: 1, level: 2, len: 4600, rank: 2, rivals: ['ROXY', 'LUCKY', 'SLATER', 'DEX', 'KAIA', 'AXEL'], money: 1200,
    goal: '在 6 名对手中冲进前二',
    pre: [
      { w: 'ROXY', t: '新面孔！这里可没有麦田给你垫着，掉下去就是大海哦～', p: 'hips' },
      { w: 'YE', t: '我找沈鸢。' },
      { w: 'ROXY', t: '大家都找她。她只见前两名。加油，小可怜。', p: 'cross' },
    ],
    mid: [{ at: 0.2, w: 'ROXY', t: '左边是悬崖，右边是我。选一个吧！' }, { at: 0.6, w: 'ZHOU', t: '护栏能救命，也能当武器。把人往上面踹。' }],
    post: [{ w: 'ROXY', t: '哎呀，真让你跑进来了。沈鸢说……她不见姓陈的。', p: 'idle' }, { w: 'LUCKY', t: '我倒是有她的行踪。不过我这人从不白给，只赌。', p: 'cross' }],
  },
  {
    id: '2-2', ch: 1, name: '赌徒', type: 'duel', theme: 1, variant: 'dusk', level: 2, len: 4200, rivals: ['LUCKY'], rivalMul: 1.04, money: 1600,
    goal: '单挑幸运仔，率先冲线',
    pre: [{ w: 'LUCKY', t: '你赢，我告诉你她在哪。我赢，陈南那辆车归我。', p: 'cross' }, { w: 'YE', t: '你就这么有把握？' }, { w: 'LUCKY', t: '我叫幸运仔。我爸就没给我起过别的名字。', p: 'hips' }],
    mid: [{ at: 0.35, w: 'LUCKY', t: '骰子还在转呢，小子！' }, { at: 0.8, w: 'LUCKY', t: '不可能……我今天早上还捡到四叶草！' }],
    post: [{ w: 'LUCKY', t: '愿赌服输。暴风雨夜，她会走悬崖那条路，一个人。', p: 'idle' }, { w: 'LUCKY', t: '送你一句：你哥出事之后，警察盯她比盯谁都紧。你去见她，他们就会来见你。' }],
  },
  {
    id: '2-3', ch: 1, name: '暴雨围堵', type: 'escape', theme: 1, variant: 'storm', level: 2, len: 5200, cops: 2, blocks: 5, money: 1800,
    goal: '甩开警察，冲出封锁线',
    pre: [{ w: 'COP', t: '前方摩托，靠边停车。陈野先生，我们等你很久了。', p: 'hips' }, { w: 'YE', t: '他们怎么知道我的名字？' }, { w: 'ZHOU', t: '别管了，跑！路障中间都留着口子，看准了钻！', p: 'point' }],
    mid: [{ at: 0.12, w: 'ZHOU', t: '前面有路障！找缺口！' }, { at: 0.4, w: 'COP', t: '各单位注意，他往悬崖去了。放钉子。' }, { at: 0.8, w: 'NATASHA', t: '喂，姓陈的。前面第二个岔口，跟着红色尾灯走。' }],
    post: [{ w: 'NATASHA', t: '骑得还行。换作你哥，刚才那几个弯不会踩刹车。', p: 'cross' }, { w: 'YE', t: '你就是沈鸢。' }, { w: 'NATASHA', t: '想从我嘴里问话，先追上我。天亮，老地方。', p: 'hips' }],
  },
  {
    id: '2-4', ch: 1, name: '红隼', type: 'boss', theme: 1, variant: 'dawn', level: 2, len: 10000, boss: 'NATASHA', bossW: 2, bossHp: 3, moves: ['dash', 'oil', 'heavy'], rivals: [], money: 2600, weapon: 2,
    goal: '击倒沈鸢 3 次',
    pre: [
      { w: 'NATASHA', t: '每个人都说是我害死了他。你也是来找我算账的？', p: 'weapon' },
      { w: 'YE', t: '那晚你就在他身后。' },
      { w: 'NATASHA', t: '对，我就在他身后。所以拿出你的本事，让我看看你配不配听后面的故事。', p: 'fist' },
    ],
    mid: [{ at: 0.1, w: 'NATASHA', t: '他教过你怎么躲链子吗？没有？可惜。' }],
    phase: ['不错，有点他的影子了。', '还不够！再来！'],
    post: [
      { w: 'NATASHA', t: '……好了。你赢了。', p: 'idle' },
      { w: 'NATASHA', t: '我和陈南本来那个月就要结婚。那晚我想冲上去护住他，一捏刹车，空的。有人剪了我的刹车油管。', p: 'cross' },
      { w: 'YE', t: '谁干的？' },
      { w: 'NATASHA', t: '响尾蛇帮的手艺。给他们付账的公司，货车天天在沙漠里跑。我要跟你一起去。' },
    ],
  },
  // ------------------------------------------------------------ 第三章
  {
    id: '3-1', ch: 2, name: '无牌货车', type: 'heist', theme: 2, level: 3, len: 7500, crates: 4, rivals: ['DEX', 'TANK'], money: 2600,
    goal: '贴住货车车尾，抢下 4 只货箱',
    pre: [{ w: 'NATASHA', t: '车厢上印着 KING CORP。押车的都有家伙，还会往路上丢油桶。', p: 'point' }, { w: 'YE', t: '所以计划是？' }, { w: 'NATASHA', t: '贴紧车尾别掉队，我教你开锁。别被油桶撞飞就行，很简单。', p: 'hips' }],
    mid: [{ at: 0.05, w: 'NATASHA', t: '跟紧！离车尾越近，撬得越快！' }, { at: 0.4, w: 'NATASHA', t: '油桶！闪开！' }],
    post: [{ w: 'NATASHA', t: '假零件、兴奋剂、还有……这是账本。铁墩五万，青鳞二十万，还有一笔付给「L.M.」。', p: 'cross' }, { w: 'YE', t: '付款人签的是什么？' }, { w: 'NATASHA', t: '一个字母。K。血路杯的老板，金先生。' }],
  },
  {
    id: '3-2', ch: 2, name: '蛇窝', type: 'takedown', theme: 2, variant: 'night', level: 3, len: 11000, count: 7, time: 165, rivals: ['VIPER', 'TANK', 'KAIA', 'RUDE BOY', 'DEX'], swapBoss: true, money: 2800, weapon: 6,
    goal: '在时限内击倒 7 名响尾蛇帮成员',
    pre: [{ w: 'VIPER', t: '嘶——有人动了我的货。', p: 'fist' }, { w: 'YE', t: '有人动了我哥的命。' }, { w: 'VIPER', t: '哦，陈南啊。他掉下去的时候，叫得可好听了。孩子们，上！', p: 'point' }],
    mid: [{ at: 0.3, w: 'VIPER', t: '怎么还没拿下？！一群废物！' }, { at: 0.7, w: 'NATASHA', t: '别恋战，青鳞溜了！' }],
    post: [{ w: 'NATASHA', t: '他往北跑了。糟了，你看天边。', p: 'point' }, { w: 'YE', t: '那是……山？' }, { w: 'NATASHA', t: '那是沙暴。骑！现在就骑！' }],
  },
  {
    id: '3-3', ch: 2, name: '沙墙', type: 'disaster', kind: 'sand', theme: 2, variant: 'sandstorm', level: 3, len: 5600, rivals: [], money: 3000,
    goal: '别让沙暴追上你，冲到终点',
    pre: [{ cap: '风先到，然后是声音，最后才是天黑。', shot: 'wide' }, { w: 'NATASHA', t: '别回头看！它比你想的快！', p: 'point' }],
    mid: [{ at: 0.15, w: 'NATASHA', t: '氮气别省着！捡路上的罐子！' }, { at: 0.55, w: 'NATASHA', t: '它咬上来了！快！快！！' }],
    post: [{ w: 'NATASHA', t: '咳……我头发里能倒出半个沙漠。', p: 'hips' }, { w: 'YE', t: '青鳞的车辙在前面断了。' }, { w: 'NATASHA', t: '那他就在前面等我们。' }],
  },
  {
    id: '3-4', ch: 2, name: '青鳞不回头', type: 'boss', theme: 2, variant: 'dusk', level: 3, len: 11000, boss: 'VIPER', bossW: 4, bossHp: 4, moves: ['dash', 'spikes', 'shock', 'ram'], rivals: ['KAIA', 'DEX'], money: 4200, weapon: 4,
    goal: '击倒青鳞 4 次',
    pre: [{ w: 'VIPER', t: '你以为是我？我只管剪刹车。二十万，两剪刀，划算。', p: 'weapon' }, { w: 'YE', t: '那最后那一脚，是谁踹的？' }, { w: 'VIPER', t: '赢了我，我就在你耳朵边上，慢慢告诉你。嘶——', p: 'fist' }],
    mid: [{ at: 0.05, w: 'NATASHA', t: '小心他撒的钉子！' }, { at: 0.25, w: 'VIPER', t: '来，电一下，不疼的！' }],
    phase: ['嘶——有意思！', '我的车！你赔！', '不……不可能……'],
    post: [
      { w: 'VIPER', t: '哈……哈……陈家的人，一个比一个难缠……', p: 'idle' },
      { w: 'VIPER', t: '动脚的人，那天骑的是警摩。L.M.，雷蒙。这条公路上最大的一枚警徽。' },
      { w: 'NATASHA', t: '难怪报告上写的是意外。报告就是他写的。', p: 'cross' },
    ],
  },
  // ------------------------------------------------------------ 第四章
  {
    id: '4-1', ch: 3, name: '霓虹入场券', type: 'race', theme: 3, level: 4, len: 5200, rank: 1, rivals: ['IKIRA', 'ROXY', 'LUCKY', 'SLATER', 'NATASHA', 'KAIA'], money: 3600,
    goal: '赢下这场街头赛',
    pre: [{ w: 'IKIRA', t: '……', p: 'cross' }, { w: 'ROXY', t: '她说欢迎来到市区。她一向话多。', p: 'hips' }, { w: 'IKIRA', t: '赢家会收到血路杯的请柬。雷蒙亲自送。你想见的，是他吧。' }],
    mid: [{ at: 0.2, w: 'ZHOU', t: '路面湿得能照镜子，提前打方向！' }, { at: 0.65, w: 'IKIRA', t: '刀，不是用来吓人的。' }],
    post: [{ w: 'IKIRA', t: '你的线路很乱。但是，很活。', p: 'cross' }, { w: 'COP', t: '精彩，精彩。陈先生，这是你的请柬。对了，我顺手给你的车加了点东西。', p: 'hips' }],
  },
  {
    id: '4-2', ch: 3, name: '别松油门', type: 'bomb', theme: 3, level: 4, len: 6000, minSpeed: 34, fuse: 9, money: 4000,
    goal: '时速不能低于 122 公里，撑到终点',
    pre: [{ w: 'COP', t: '坐垫底下，两公斤。时速掉到一百二以下，它就开始倒数。', p: 'cross' }, { w: 'YE', t: '市区限速六十。' }, { w: 'COP', t: '那就请你超速行驶。祝你好运，陈先生。', p: 'point' }],
    mid: [{ at: 0.05, w: 'ZHOU', t: '别慌！我认识一个拆弹的，在城南码头！别停，千万别停！' }, { at: 0.4, w: 'ZHOU', t: '摔了也别怕，赶紧爬起来，它会给你几秒！' }, { at: 0.85, w: 'ZHOU', t: '看见码头的灯了！最后一公里！' }],
    post: [{ w: 'ZHOU', t: '红线……还是蓝线……啊，剪错了。', p: 'idle' }, { w: 'YE', t: '什么？！' }, { w: 'ZHOU', t: '开个玩笑。拆了。我手到现在还抖呢。', p: 'hips' }],
  },
  {
    id: '4-3', ch: 3, name: '全城通缉', type: 'escape', theme: 3, level: 4, len: 6600, cops: 3, blocks: 8, heli: true, money: 4600,
    goal: '在直升机和全城警力的围捕下逃出市区',
    pre: [{ cap: '「各单位注意，嫌犯陈野，危险，可以击倒。」', shot: 'high' }, { w: 'NATASHA', t: '雷蒙急了。账本复印件现在贴满了整条街，你干的？', p: 'hips' }, { w: 'YE', t: '洛克茜干的。她还加了猫耳朵。' }, { w: 'NATASHA', t: '头顶有直升机，别待在光圈里！', p: 'point' }],
    mid: [{ at: 0.15, w: '警察', t: '我们看见他了！封锁下一个路口！' }, { at: 0.5, w: 'NATASHA', t: '躲开探照灯，它照着你，警车就会一直来！' }, { at: 0.85, w: 'ZHOU', t: '出城口！冲过去！' }],
    post: [{ w: 'NATASHA', t: '他自己来了。一个人，没开警灯。', p: 'cross' }, { w: 'YE', t: '正好。' }],
  },
  {
    id: '4-4', ch: 3, name: '卸下警徽', type: 'boss', theme: 3, level: 4, len: 12000, boss: 'COP', bossW: 5, bossHp: 3, moves: ['ram', 'spikes', 'call', 'heavy'], rivals: [], money: 6500, weapon: 5,
    goal: '击倒雷蒙警长 3 次',
    pre: [
      { w: 'COP', t: '三十年，陈先生。三十年我抓飞车党，他们缴了罚款，第二天照样上路。', p: 'hips' },
      { w: 'COP', t: '后来金先生告诉我，与其抓他们，不如养着他们。', p: 'cross' },
      { w: 'YE', t: '你踹了我哥一脚。' },
      { w: 'COP', t: '我执行了命令。现在，我再执行一次。', p: 'weapon' },
    ],
    mid: [{ at: 0.08, w: 'COP', t: '袭警，加十年！' }, { at: 0.3, w: 'COP', t: '呼叫支援！立刻！' }],
    phase: ['你和你哥一样，不知道什么时候该停！', '支援呢？！我的支援呢！'],
    post: [
      { w: 'COP', t: '咳……你以为……你在替死人报仇？', p: 'idle' },
      { w: 'COP', t: '掉下去的是车。人，金先生捞上来了。医了半年，欠了他一辈子。' },
      { w: 'YE', t: '……你说什么？' },
      { w: 'COP', t: '去血路杯吧。去看看那个没有脸的冠军。然后你告诉我，你打算怎么办。' },
    ],
  },
  // ------------------------------------------------------------ 第五章
  {
    id: '5-1', ch: 4, name: '半决赛', type: 'race', theme: 4, variant: 'blizzard', level: 5, len: 5600, rank: 3, rivals: ['IKIRA', 'NATASHA', 'AXEL', 'LUCKY', 'KAIA', 'ROXY', 'TANK'], money: 6000,
    goal: '在暴风雪中冲进前三，晋级决赛',
    pre: [{ w: 'KING', t: '女士们先生们，欢迎来到第十六届血路杯！今年的故事格外动人：弟弟，来找哥哥了！', p: 'hips' }, { w: 'YE', t: '金先生。' }, { w: 'KING', t: '跑，孩子。你跑得越快，票房就越好。', p: 'cross' }],
    mid: [{ at: 0.15, w: 'ZHOU', t: '能见度太低了，看导向牌！' }, { at: 0.6, w: 'AXEL', t: '老子在这座山上跑了三十年，还没见过这么大的雪！' }],
    post: [{ w: 'AXEL', t: '小子，你哥最后一个弯前面有块蓝色的路牌。我那天在后头，看见他过弯时回了头。', p: 'cross' }, { w: 'YE', t: '回头？' }, { w: 'AXEL', t: '他在找人。他在找你说的那个姑娘。' }],
  },
  {
    id: '5-2', ch: 4, name: '极光与刀', type: 'duel', theme: 4, variant: 'aurora', level: 5, len: 5000, rivals: ['IKIRA'], rivalMul: 1.0, money: 7000, weapon: 8,
    goal: '单挑霜见，率先冲线',
    pre: [{ w: 'IKIRA', t: '决赛只有一个名额。我和你，今晚。', p: 'weapon' }, { w: 'YE', t: '你明明可以赢得更容易。' }, { w: 'IKIRA', t: '你哥教我过弯。我欠他一场，干净的比赛。', p: 'cross' }],
    mid: [{ at: 0.4, w: 'IKIRA', t: '很好。不要看我，看弯心。' }, { at: 0.85, w: 'IKIRA', t: '……就是这样。' }],
    post: [{ w: 'IKIRA', t: '拿着。刀比人诚实。', p: 'idle' }, { w: 'IKIRA', t: '无面人过弯的时候，会先松一下左手。这个习惯，我只在一个人身上见过。' }],
  },
  {
    id: '5-3', ch: 4, name: '无面人', type: 'boss', theme: 4, level: 5, len: 13000, boss: 'NULL', bossW: 1, bossHp: 4, moves: ['dash', 'ram', 'heavy', 'oil'], rivals: [], money: 9000,
    goal: '击倒无面人 4 次',
    pre: [{ cap: '决赛。同一座山，同一个弯。', shot: 'wide' }, { w: 'NULL', t: '……', p: 'weapon' }, { w: 'YE', t: '哥。' }, { w: 'NULL', t: '…………', p: 'fist' }, { w: 'KING', t: '他听不见你。他只听得见我。发车！', p: 'point' }],
    mid: [{ at: 0.05, w: 'NATASHA', t: '他过弯松左手了。是他。真的是他……' }, { at: 0.2, w: 'YE', t: '哥！是我！阿野！' }],
    phase: ['……', '……野？', '走……开……'],
    post: [
      { w: 'NAN', t: '……阿野？你怎么……长这么高了。', p: 'idle' },
      { w: 'YE', t: '你怎么瘦成这样了。' },
      { w: 'NAN', t: '他在头盔里装了东西。每次我想停，就……算了。手套收到了？' },
      { w: 'KING', t: '真感人。可惜，血路杯不需要两个冠军。炸山。', p: 'cross' },
      { ask: [{ t: '「上车，哥。我带你下去。」', v: 'brother' }, { t: '「金先生，你给我等着。」', v: 'revenge' }], key: 'finale' },
    ],
  },
  {
    id: '5-4', ch: 4, name: '雪崩', type: 'disaster', kind: 'snow', theme: 4, variant: 'dusk', level: 5, len: 6400, rivals: [], money: 9000,
    goal: '跑赢雪崩',
    pre: [{ cap: '整座山动了一下。然后，它开始追我们。', shot: 'high' }, { w: 'NAN', t: '别看后视镜！最后一个弯，走外线！', p: 'point' }],
    mid: [{ at: 0.12, w: 'NAN', t: '压低！再低！' }, { at: 0.5, w: 'NAN', t: '前面有坡，飞过去！' }, { at: 0.86, w: 'NAN', t: '就是这个弯。一年前……走外线，阿野！' }],
    post: [{ w: 'NAN', t: '……过来了。我们过来了。', p: 'hips' }, { w: 'NATASHA', t: '陈南，你欠我一枚戒指，还有一年的电话费。', p: 'cross' }, { w: 'YE', t: '你们俩先叙旧。我还有一辆车要追。' }],
  },
  {
    id: '5-5', ch: 4, name: '末路', type: 'smash', theme: 4, variant: 'dawn', level: 5, len: 9000, armor: 100, rivals: ['TANK'], money: 20000,
    goal: '在金先生逃出山口前，砸烂他的装甲车',
    pre: [{ w: 'KING', t: '开快点！那小子疯了！', p: 'point' }, { w: 'YE', t: '五万，二十万，一个警徽，还有我哥的一年。今天，连本带利。', p: 'fist' }],
    mid: [{ at: 0.08, w: 'NAN', t: '贴上去砸！重击更疼！' }, { at: 0.3, w: 'KING', t: '丢下去！什么都行，都给我丢下去！' }, { at: 0.6, w: 'KING', t: '你要多少钱？！你开个价！' }],
    post: [
      { w: 'KING', t: '我有律师……我有市长的电话……', p: 'idle' },
      { w: 'YE', t: '你有的是时间慢慢打。', p: 'cross' },
      { ending: true },
    ],
  },
];

export const ENDINGS = {
  brother: [
    { cap: '那年春天，老周的修车铺换了块新招牌：「陈氏兄弟」。', shot: 'wide', cast: ['YE', 'NAN', 'NATASHA'] },
    { cap: '血路杯停办了。奖杯被洛克茜拿去养了一缸金鱼。', shot: 'close' },
    { cap: '我哥的左手一直没好利索，过弯的时候，还是会先松一下。', shot: 'low' },
    { cap: '不过没关系。现在，我骑在他左边。', shot: 'wide' },
  ],
  revenge: [
    { cap: '金先生判了十九年。宣判那天，法院门口停了一百二十七辆摩托。', shot: 'high', cast: ['YE'] },
    { cap: '他们管我叫新的无冕之王。我没去领奖。', shot: 'close' },
    { cap: '我哥说，我变得有点像那个戴头盔的他。', shot: 'low' },
    { cap: '所以我摘了头盔，把油门拧到底，让风把那句话吹散。', shot: 'wide' },
  ],
};

export const missionIndex = (id) => MISSIONS.findIndex((m) => m.id === id);
