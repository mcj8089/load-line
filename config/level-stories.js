// config/level-stories.js — 18 关各自的主题名 / 短剧情 / 机制说明 / 难点 / 目标 / 彩蛋
// 与 levels.js 的玩法数值分开：文案改这里，手感改那里。
// 原则：每关是一个独立小场景小故事，剧情之间不必连贯。

export const STORIES = {
  1: {
    theme: { en: "Quarry Yard · Dry Noon", zh: "采沙场 · 干晴正午" },
    name: { en: "THE FIRST SPAN", zh: "第一道沟" },
    story: {
      en: "First shift. The foreman points at the washout ditch and says nothing except: don't fall in.",
      zh: "第一天上工。工头指了指被水冲出的料沟，只说了一句：别掉下去。"
    },
    mechanic: { en: "One drawn beam, both ends on solid ground.", zh: "画一根梁，两端都得落在实地上。" },
    challenge: {
      en: "A beam that ends in mid-air simply falls out of the world. Aim for the ledge lip, not the void.",
      zh: "梁端悬空就会整根掉出世界。瞄准对岸的台沿，别瞄准空气。"
    },
    goal: { en: "Collect 3 stars, drive to the flag.", zh: "吃满 3 颗星，把车开到旗子下。" },
    secret: { en: "A dog asleep in an old tire. Drive over it: it barks, and drops a coin.", zh: "一只在旧轮胎里睡觉的狗。碾过去它会叫一声，掉一枚金币。" }
  },
  2: {
    theme: { en: "Scree Slope · High Sun", zh: "碎石坡 · 正午烈日" },
    name: { en: "THE UPHILL BET", zh: "上坡的赌注" },
    story: {
      en: "The old hand bets a beer that uphill saves ink. Same distance, shorter beam, flatter arc.",
      zh: "老司机拿一瓶啤酒打赌说上坡更省墨：同样的水平距离，梁更短、弧更平。"
    },
    mechanic: { en: "Ink is length. A rising span costs less than a flat one.", zh: "墨量就是长度。上扬的跨比拉平更省。" },
    challenge: {
      en: "The far ledge sits higher. A flat beam eats your budget; a rising one leaves margin.",
      zh: "对岸高出一截。拉平的梁会吃掉预算，上扬的梁才留得下余量。"
    },
    goal: { en: "3 stars, cross inside the ink budget.", zh: "3 颗星，在墨量预算内过河。" },
    secret: { en: "An old warning sign leaning into the slope. Nudge it: it clangs and pays out.", zh: "坡边歪着的旧警示牌。蹭一下会响一声，然后吐出一枚金币。" }
  },
  3: {
    theme: { en: "Aggregate Yard · Grey Fog", zh: "料场 · 灰雾" },
    name: { en: "THE GAUGE", zh: "贴在梁上的表" },
    story: {
      en: "An engineer tapes a strain gauge to your beam and says: keep it out of the red. That's all the help you get.",
      zh: "工程师在你的梁上贴了应变计，只说：别让它进红区。这就是全部帮助。"
    },
    mechanic: { en: "Load meter: live sag and stress, red means the beam is about to snap.", zh: "载荷表：实时挠度与应力，红区意味着随时会断。" },
    challenge: {
      en: "The longest span you can draw is not the one that survives. Read the gauge before you throttle.",
      zh: "你能画的最长跨，不等于撑得住的那根。给油之前先看表。"
    },
    goal: { en: "3 stars without a single snap.", zh: "一根梁都不许断，吃满 3 星。" },
    secret: { en: "A tool locker behind the yard post. Honk at it and something rattles out.", zh: "料柱后面的工具柜。按喇叭它会把里面的东西晃出来。" }
  },
  4: {
    theme: { en: "Quarry Pit · Rock Walls", zh: "采石深坑 · 岩壁" },
    name: { en: "BOLT LINES", zh: "只有锚栓吃得住的岸" },
    story: {
      en: "Last night's wind loosened the pit lip. Loose rock won't hold a beam — only the anchor bolts will.",
      zh: "昨夜的大风把坑沿刮松了。松碎石吃不住梁，只有预埋的锚栓吃得住。"
    },
    mechanic: { en: "Anchor: both beam ends must land on the bolt heads.", zh: "锚栓：梁端必须落在锚栓头上。" },
    challenge: {
      en: "Bolts are set back from the edge. Reach the bolt, not the lip; miss by a hand and it slides off.",
      zh: "锚栓退在台沿后面。够到锚栓，别够到台沿；差一掌就会滑脱。"
    },
    goal: { en: "3 stars, beam anchored on both sides.", zh: "3 颗星，梁两端都焊在锚栓上。" },
    secret: { en: "Chalk graffiti on the pit wall: three arrows and a name. Touch the arrows.", zh: "坑壁上的粉笔涂鸦：三道箭头和一个名字。碰一下那三道箭头。" }
  },
  5: {
    theme: { en: "Pit Bottom · Night Shift", zh: "坑底 · 夜班" },
    name: { en: "SLACK CABLE", zh: "最后一盘钢缆" },
    story: {
      en: "The warehouse is empty except for one coil of soft cable. It will bend where it wants, not where you want.",
      zh: "仓库里只剩一盘软钢缆。它弯在自己想弯的地方，不是你想让它弯的地方。"
    },
    mechanic: { en: "Slack: the same drawn line sags hard — a slack cable is barely a bridge.", zh: "软绳：同样一笔会大幅下沉，松弛的缆基本不算桥。" },
    challenge: {
      en: "Keep it short and pre-tensioned. A long soft span bottoms out before the truck's rear axle leaves.",
      zh: "画短、绷紧。又长又软的一笔，车尾还没离岸就沉到底了。"
    },
    goal: { en: "3 stars over a cable that never drags the pit floor.", zh: "3 颗星，钢缆一次都不许拖到坑底。" },
    secret: { en: "A miner's lamp blinks twice, then again. Watch it three times for a coin.", zh: "一盏矿灯闪两下、再闪两下。盯满三轮，它会掉出一枚金币。" }
  },
  6: {
    theme: { en: "Collapsed Drift · Dust", zh: "塌方坑道 · 浮尘" },
    name: { en: "HALF BEAM", zh: "上一班留下的半根梁" },
    story: {
      en: "The shift before you left half a beam hanging over the drift. It looks fine. It is not fine.",
      zh: "上一班在坑道口留了半根梁。看着还行，其实不行。"
    },
    mechanic: { en: "Cut: a cracked preset beam is in the way — erase it before you build your own.", zh: "旧裂梁：场上有根预置的裂梁挡路，先擦掉再画自己的。" },
    challenge: {
      en: "Erasing costs a tap, not ink — but it also means your new beam has to do all the work.",
      zh: "擦掉不花墨，只花一次点击；但那意味着新梁得独自扛住全部。"
    },
    goal: { en: "3 stars on a beam you laid yourself.", zh: "3 颗星，走过去的那根必须是你自己画的。" },
    secret: { en: "An old crew badge in the dust. Pick it up and the coin comes with it.", zh: "浮尘里一枚旧工牌。捡起来，金币跟着就出来了。" }
  },
  7: {
    theme: { en: "Shipbreaking Yard · Rust", zh: "拆船坞 · 铁锈" },
    name: { en: "THE BRACE", zh: "一桶支柱" },
    story: {
      en: "The foreman kicks a bucket of props across the deck: if the span is too long, hold it up.",
      zh: "工头把一桶支柱踢到你脚边：跨太长，就把它顶住。"
    },
    mechanic: { en: "Brace: drop one prop under the beam's midspan from the assist slot.", zh: "支撑：从助攻位在梁中段打一根支柱。" },
    challenge: {
      en: "The prop must sit under the sag, not under the ends. Put it where the beam is deepest.",
      zh: "支柱要顶在梁最沉的地方，不是顶在两端。"
    },
    goal: { en: "3 stars on a braced long span.", zh: "3 颗星，长跨靠支柱顶过去。" },
    secret: { en: "A gull nest inside a hull plate. Leave it be and it still pays — one coin, no alarm.", zh: "船壳板里的海鸥窝。别惊动它，它照样给钱：一枚金币，不闹。" }
  },
  8: {
    theme: { en: "Canyon Rim · Sunset", zh: "峡谷边缘 · 落日" },
    name: { en: "NO THROTTLE", zh: "油门线断了" },
    story: {
      en: "The throttle cable snapped an hour ago. Gravity is your engine now — and it only works downhill.",
      zh: "油门线一小时前就断了。现在重力就是你的发动机，而且它只在下坡时工作。"
    },
    mechanic: { en: "Coast: no drive force. Build the beam as a descent and let the truck roll.", zh: "惯性：没有驱动力。把梁搭成下坡，让车自己滑。" },
    challenge: {
      en: "Too flat and it stalls on the beam. Too steep and it launches past the flag.",
      zh: "太平就在梁上停住，太陡就冲过旗子。"
    },
    goal: { en: "3 stars, stop before the rim ends.", zh: "3 颗星，并且别冲出崖沿。" },
    secret: { en: "The sun sits exactly on the flagpole for ten seconds. Cross then, and it counts.", zh: "落日正好压在旗杆上十秒。挑那十秒过河，它会算数。" }
  },
  9: {
    theme: { en: "Canyon Rim · Moon", zh: "峡谷边缘 · 月夜" },
    name: { en: "NIGHT WIND", zh: "月下的长风" },
    story: {
      en: "After dark the valley wind starts up. It doesn't push the truck off — it pushes it sideways, slowly, all the way across.",
      zh: "入夜后谷风起来了。它不会一下把车掀下去，只是一路慢慢往侧向推。"
    },
    mechanic: { en: "Gust: a periodic crosswind nudges the truck while it is on the beam.", zh: "阵风：周期性横风，车在梁上时持续被侧推。" },
    challenge: {
      en: "Correct early. The gust cycle is long enough to lull you and short enough to ruin the last metre.",
      zh: "要提前修正。风的周期长到让你放松，又短到足够毁掉最后那一米。"
    },
    goal: { en: "3 stars, truck still on the beam at the far lip.", zh: "3 颗星，到对岸时车还得在梁上。" },
    secret: { en: "A bird crosses the moon. Three crossings, and it drops something shiny.", zh: "有只鸟从月亮前飞过。飞满三次，它掉下点发亮的东西。" }
  },
  10: {
    theme: { en: "Salt Flat · White Noon", zh: "盐滩 · 白昼" },
    name: { en: "SPINNING SALT", zh: "盐壳上的空转" },
    story: {
      en: "The salt crust is like glass. Full throttle just polishes it.",
      zh: "盐壳跟玻璃一样。给满油只是把它擦亮。"
    },
    mechanic: { en: "Slippery: low friction, wheelspin eats your momentum.", zh: "打滑：摩擦低，空转吃掉你的动量。" },
    challenge: {
      en: "Feather it. Short taps, long glides; a heavy foot parks you in place.",
      zh: "轻点。短按长滑；重脚只会把你钉在原地。"
    },
    goal: { en: "3 stars with no wheelspin stall.", zh: "3 颗星，且不许因为空转停住。" },
    secret: { en: "A bottle sealed in a salt crystal. The truck's shadow reveals it before you get there.", zh: "盐结晶里封着一只旧汽水瓶。车的影子会先一步照出它的位置。" }
  },
  11: {
    theme: { en: "Salt Flat · Sandstorm", zh: "盐滩 · 沙暴" },
    name: { en: "SANDSTORM", zh: "沙暴里的横风" },
    story: {
      en: "The storm front hits at the same time as the salt gets slick. Everything you learned, at once.",
      zh: "沙暴压过来的同时盐面也变滑了。你学过的所有东西，一起来。"
    },
    mechanic: { en: "Slippery + gust: low grip and a crosswind that never lets up.", zh: "打滑 + 阵风：抓地低，横风又不停。" },
    challenge: {
      en: "You cannot fight both. Pick the gust window, spend your thrust in it, coast through the rest.",
      zh: "你没法同时对抗两个。挑风的间隙给力，其余时候滑过去。"
    },
    goal: { en: "3 stars, no stall and no drop.", zh: "3 颗星，不许停住也不许掉下去。" },
    secret: { en: "A radio half-buried in the sand, still playing. It hums a coin into your pocket.", zh: "沙里半埋着一台收音机，还在响。它哼着哼着往你兜里送了一枚金币。" }
  },
  12: {
    theme: { en: "Salt Depot · Night Lights", zh: "盐滩驿站 · 夜灯" },
    name: { en: "LAST WELD", zh: "焊枪的最后一格" },
    story: {
      en: "One rod left in the welder. One joint gets pinned, the other has to trust the beam.",
      zh: "焊枪里只剩一格。你只能焊死一个接头，另一头得靠梁自己。" }
    ,
    mechanic: { en: "Weld: spend your single weld to pin one beam end rigid.", zh: "焊接：用掉唯一一次焊枪，把梁的一端焊死。" },
    challenge: {
      en: "Weld the end that will be loaded first — the end the truck reaches last is the one that peels up.",
      zh: "焊住先受力的那头；车最后压到的那头，才是会翘起来的那头。"
    },
    goal: { en: "3 stars with the weld spent on the loaded end.", zh: "3 颗星，焊枪必须花在受力最大的那头。" },
    secret: { en: "A cat asleep on the light gantry. The lamps flicker when it stretches.", zh: "灯架上睡着一只猫。它伸懒腰的时候灯会闪。" }
  },
  13: {
    theme: { en: "Frozen Quarry · Ice", zh: "冰封采石场 · 冰面" },
    name: { en: "FROZEN LEDGER", zh: "冰面上的账" },
    story: {
      en: "The old bench is iced over. Under the ice is water, and under the water is last year's floor.",
      zh: "老台阶结了冰。冰下面是水，水下面是去年的坑底。"
    },
    mechanic: { en: "Slack + slippery: a soft cable over a glassy ledge.", zh: "软绳 + 打滑（新：冰面）：软缆挂在镜面台沿上，摩擦只给到 0.42，缆也比平时更软。" },
    challenge: {
      en: "The cable sags, the ice gives nothing back. Draw the shortest soft span you can live with.",
      zh: "缆会沉，冰面一点不给你回弹。画出你能接受的最短软跨。"
    },
    goal: { en: "3 stars, never touch the ice with the truck body.", zh: "3 颗星，车身一次都别蹭到冰面。" },
    secret: { en: "A tire frozen inside the ice sheet, half visible. The ice shows you the rest.", zh: "冰层里冻着半只轮胎。冰面会替你把另一半显出来。" }
  },
  14: {
    theme: { en: "Lava Seam · Dusk", zh: "熔岩裂隙 · 黄昏" },
    name: { en: "LAVA ANCHOR", zh: "熔岩边的锚" },
    story: {
      en: "The rock is hot enough that a beam end just slides. Bolts are the only thing still holding.",
      zh: "岩面烫到梁端会打滑。还咬得住东西的，只剩锚栓。"
    },
    mechanic: { en: "Anchor + cut: cracked beams on hot rock, anchors the only hard points.", zh: "锚栓 + 旧裂梁（新：热应力）：锚栓是唯一的硬点；梁在热岩上挠度上限从 0.24 收到 0.19，同样的跨更早断。" },
    challenge: {
      en: "Erase the old cracked beam first — anchoring it to a bolt just makes the bolt fail with it.",
      zh: "先把那根旧裂梁擦掉。把它焊到锚栓上，只会让锚栓陪它一起断。"
    },
    goal: { en: "3 stars on a beam anchored at both hot ends.", zh: "3 颗星，两端都焊在热岩锚栓上。" },
    secret: { en: "An iron drum sitting in a lava seam, glowing red. Nudge it and it rings like a bell.", zh: "熔缝里搁着一只铁桶，烧得通红。碰一下它会像钟一样响。" }
  },
  15: {
    theme: { en: "High Plateau · Wind", zh: "高原风口 · 疾风" },
    name: { en: "DEAD ENGINE", zh: "熄火的高原" },
    story: {
      en: "Thin air, dead engine. The ridge falls away in front of you and the wind does not care which way you wanted to go.",
      zh: "空气稀薄，发动机熄火。山脊在眼前塌下去，风不在乎你想去哪边。"
    },
    mechanic: { en: "Coast + gust: no drive force, and a crosswind on top of it.", zh: "惯性 + 阵风（新：高原稀薄）：没有驱动力、还要扛横风，而且发动机推力只剩 82%。" },
    challenge: {
      en: "You get one descent and one gust window. Line them up, or you park in the middle of a beam.",
      zh: "你只有一次下坡和一段风的间隙。对不上，就停在梁中间。"
    },
    goal: { en: "3 stars on a single roll.", zh: "3 颗星，一趟滑到底。" },
    secret: { en: "Prayer flags strung across the gap. Count five colours and something falls loose.", zh: "缺口上挂着一串风马旗。数满五种颜色，会有东西掉下来。" }
  },
  16: {
    theme: { en: "Dry Pump · Dust", zh: "废弃加油站 · 沙尘" },
    name: { en: "DRY PUMP", zh: "抽不出油的泵" },
    story: {
      en: "The pump is dry, the ground is dust, and the only tool left in the shed is the welder.",
      zh: "泵抽不出油，地面全是浮土，工具棚里只剩那台焊机。"
    },
    mechanic: { en: "Weld + slippery: pin one end, feather the rest.", zh: "焊接 + 打滑（新：油泵抽空）：焊死一头、靠轻脚，而且油门一直踩着会热衰减，最高掉到 55% 推力，松脚才回劲。" },
    challenge: {
      en: "The welded end holds, so all the slip moves to the loose end — that is where you will lose it.",
      zh: "焊死的那头是稳的，所以打滑全转移到松的那头——你就栽在那里。"
    },
    goal: { en: "3 stars, weld on the loose-side joint.", zh: "3 颗星，焊枪用在该焊的那一头。" },
    secret: { en: "The nozzle still drips. Catch the last drop with the truck nose.", zh: "油枪还在滴。用鼻尖接住最后一滴。" }
  },
  17: {
    theme: { en: "Shipyard · Dusk Storm", zh: "船坞 · 黄昏风暴" },
    name: { en: "WIND & RUST", zh: "大风与旧梁" },
    story: {
      en: "Out on the hull deck there is an old cracked span, two anchors and a crosswind coming off the water.",
      zh: "船壳甲板上有一根旧裂梁、两个锚栓，还有从水面刮来的横风。"
    },
    mechanic: { en: "Anchor + cut + gust: three rules in one crossing.", zh: "锚栓 + 旧裂梁 + 阵风（新：风暴递增）：三条规矩一起上，且风在 26 秒内涨到 1.9 倍，越拖越难。" },
    challenge: {
      en: "Erase, anchor, then time the wind. Get the order wrong and you have spent your ink for nothing.",
      zh: "先擦、再锚、最后等风。顺序错了，墨就白花了。"
    },
    goal: { en: "3 stars, every end on a bolt.", zh: "3 颗星，每个梁端都在锚栓上。" },
    secret: { en: "Gulls circling the mast. They only settle when you stop on the deck.", zh: "桅杆边盘旋的海鸥。你只要在甲板上停住，它们就会落下来。" }
  },
  18: {
    theme: { en: "Blizzard · Whiteout", zh: "暴雪 · 白茫茫" },
    name: { en: "WHITEOUT", zh: "白茫茫" },
    story: {
      en: "Last run of the season. You cannot see the far ledge, only the flag, and the beam has to be right the first time.",
      zh: "这个季节最后一趟。你看不见对岸，只看得见旗子，而梁必须一次画对。"
    },
    mechanic: { en: "Anchor + slack + gust + tight sag limit: everything at once, with no margin.", zh: "锚栓 + 软绳 + 阵风 + 挠度上限 0.18（新：白盲）：全上，且门槛比任何一关都严，没有试错余量。" },
    challenge: {
      en: "No retry buffer. Ink is barely enough for the correct span and you cannot see where the ledge ends.",
      zh: "没有试错余量。墨量刚好够画对的那一根，而你看不清台沿在哪。"
    },
    goal: { en: "3 stars, one beam, one shot.", zh: "3 颗星，一根梁，一次成。" },
    secret: { en: "A snowman built from three tires and a flagpole. The nose is a bolt.", zh: "一个用三只轮胎和半截旗杆堆的雪人。它的鼻子是颗锚栓。" }
  }
};

/** 取某关文案（缺省回退英文） */
export function storyOf(id, lang) {
  const s = STORIES[id];
  if (!s) return null;
  const pick = (o) => (o && (o[lang] || o.en)) || "";
  return {
    theme: pick(s.theme),
    name: pick(s.name),
    story: pick(s.story),
    mechanic: pick(s.mechanic),
    challenge: pick(s.challenge),
    goal: pick(s.goal),
    secret: pick(s.secret)
  };
}
