import type {
  BeadCategory,
  BeadColor,
  BeadZone,
  PaletteSeries,
  RawBeadColor
} from '../types/bead'
import { getContrastTextColor, hexToRgb, rgbToLab } from '../utils/colorScience'

/**
 * 国内融合豆（Mard 规范）完整 221 色 + 291 色扩展全套标准色卡数据
 *
 * 标准 221 色分布：
 * - A 区（黄/橙色系）：A01–A26 (26)
 * - B 区（绿色系）：B01–B32 (32)
 * - C 区（蓝色系）：C01–C29 (29)
 * - D 区（紫色系）：D01–D26 (26)
 * - E 区（粉/洋红色系）：E01–E24 (24)
 * - F 区（正红/棕红系）：F01–F25 (25)
 * - G 区（肤色/棕褐/大地色系）：G01–G21 (21)
 * - H 区（黑白灰无彩色系）：H01–H23 (23)
 * - M 区（莫兰迪灰调色系）：M01–M15 (15)
 * 小计：221 色
 *
 * 291 色扩展补充 (+70 色)：
 * - G22–G27 (6)：皮肤高阶渐变扩展色（纯色）
 * - M16–M21 (6)：莫兰迪低饱和灰调扩展色（纯色）
 * - P01–P16 (16)：珠光效果豆（特殊效果色）
 * - Q01–Q06 (6)：温变效果豆（特殊效果色）
 * - R01–R14 (14)：果冻半透效果豆（特殊效果色）
 * - T01–T06 (6)：全透明/冰透效果豆（特殊效果色）
 * - Y01–Y08 (8)：夜光蓄光效果豆（特殊效果色）
 * - ZG01–ZG08 (8)：光变/幻彩效果豆（特殊效果色）
 * 合计：291 色
 */
const RAW_BEAD_PALETTE: RawBeadColor[] = [
  // ==================== A 区：黄 / 橙色系 (26色 · 221标准) ====================
  { code: 'A01', name: '奶油浅黄', hex: '#FAF4C8', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A02', name: '香草米黄', hex: '#FBF3B5', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A03', name: '柠檬嫩黄', hex: '#FAF089', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A04', name: '亮柠檬黄', hex: '#FCEE5B', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A05', name: '向日葵黄', hex: '#FCD635', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A06', name: '明橘黄', hex: '#FCA92E', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A07', name: '甜橙橘', hex: '#FA7B35', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A08', name: '鹅蛋黄', hex: '#E6CA3C', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A09', name: '杏子暖橘', hex: '#F79D65', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A10', name: '胡萝卜橙', hex: '#F57A29', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A11', name: '浅蜜杏黄', hex: '#FCD59C', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A12', name: '蜜瓜橘粉', hex: '#F8A985', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A13', name: '南瓜亮橙', hex: '#FFBE4F', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A14', name: '柿子红橙', hex: '#F05A28', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A15', name: '雏菊浅黄', hex: '#FFF475', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A16', name: '蛋奶柔黄', hex: '#FFF7AE', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A17', name: '金盏暖黄', hex: '#FDE16D', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A18', name: '焦糖蜜橘', hex: '#F9B572', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A19', name: '珊瑚暖橘', hex: '#F48466', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A20', name: '蜂蜜金黄', hex: '#F6CC4F', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A21', name: '麦穗淡黄', hex: '#F2DC91', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A22', name: '荧光黄绿', hex: '#EDF556', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A23', name: '落日杏橙', hex: '#E9C5A8', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A24', name: '淡青柠黄', hex: '#F4F7A4', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A25', name: '芒果深黄', hex: '#F5B82E', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A26', name: '琥珀姜黄', hex: '#D99B26', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },

  // ==================== B 区：绿色系 (32色 · 221标准) ====================
  { code: 'B01', name: '青柠嫩绿', hex: '#DDF26B', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B02', name: '草芽鲜绿', hex: '#9EE048', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B03', name: '苹果浅绿', hex: '#A5E89B', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B04', name: '翠叶亮绿', hex: '#58C450', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B05', name: '森林正绿', hex: '#37A348', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B06', name: '翡翠青绿', hex: '#63CBB2', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B07', name: '孔雀碧绿', hex: '#2E9E8B', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B08', name: '松柏深绿', hex: '#1F7A4C', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B09', name: '墨松暗绿', hex: '#1E4D36', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B10', name: '薄荷冰绿', hex: '#A8E6CF', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B11', name: '橄榄军绿', hex: '#697836', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B12', name: '黛绿幽松', hex: '#1E5B45', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B13', name: '抹茶浅绿', hex: '#CFE87E', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B14', name: '春芽黄绿', hex: '#B3DC43', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B15', name: '苔藓深绿', hex: '#396E35', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B16', name: '奶霜浅绿', hex: '#D7F3C2', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B17', name: '牛油果绿', hex: '#88A643', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B18', name: '柳叶黄绿', hex: '#C5DF56', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B19', name: '蒂芙尼绿', hex: '#3AC2B8', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B20', name: '水薄荷绿', hex: '#C6F0DF', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B21', name: '深海蓝绿', hex: '#1B6E6A', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B22', name: '玄青暗绿', hex: '#134643', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B23', name: '枯叶橄榄', hex: '#4E5B2A', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B24', name: '淡鹅黄绿', hex: '#E8F4B5', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B25', name: '灰松石绿', hex: '#5D8E7D', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B26', name: '芥末草绿', hex: '#A59E39', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B27', name: '初春嫩绿', hex: '#D0E9A8', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B28', name: '浅青玉绿', hex: '#9AD4BE', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B29', name: '竹影黄绿', hex: '#C8D65E', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B30', name: '冷雾浅绿', hex: '#E4F5D3', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B31', name: '豆沙浅绿', hex: '#B4D6A4', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B32', name: '青苔灰绿', hex: '#7FA174', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },

  // ==================== C 区：蓝色系 (29色 · 221标准) ====================
  { code: 'C01', name: '冰川极浅蓝', hex: '#E6F7FA', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C02', name: '晴空水蓝', hex: '#B9EBF5', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C03', name: '浅天蓝', hex: '#9CD5F5', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C04', name: '晴天亮蓝', hex: '#4EB2ED', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C05', name: '湖心蔚蓝', hex: '#2898DE', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C06', name: '矢车菊蓝', hex: '#5D8EE8', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C07', name: '钴蓝正蓝', hex: '#2F65CC', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C08', name: '皇家深蓝', hex: '#1D47A6', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C09', name: '群青宝蓝', hex: '#283996', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C10', name: '海洋松石蓝', hex: '#3BC5D4', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C11', name: '孔雀青蓝', hex: '#1E9BB0', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C12', name: '午夜藏蓝', hex: '#1E2C52', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C13', name: '雾霭浅蓝', hex: '#B8D4F4', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C14', name: '雪域冰蓝', hex: '#D8F1F8', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C15', name: '碧波浅青', hex: '#63D4DC', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C16', name: '普鲁士蓝', hex: '#1B5A8C', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C17', name: '琉璃亮青', hex: '#4AD3E6', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C18', name: '深邃海军蓝', hex: '#1F3A68', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C19', name: '钢青灰蓝', hex: '#3986A8', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C20', name: '深海牛仔蓝', hex: '#28649C', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C21', name: '云朵婴儿蓝', hex: '#D0E4F9', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C22', name: '雾蓝灰青', hex: '#7DA8C4', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C23', name: '淡海盐蓝', hex: '#C6E3F0', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C24', name: '粉彩天蓝', hex: '#8CC4EE', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C25', name: '浅湖水青', hex: '#A4E2E6', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C26', name: '靛青蓝', hex: '#4772B8', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C27', name: '淡紫调蓝', hex: '#B4C8EE', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C28', name: '灰调丹宁蓝', hex: '#5E84B5', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C29', name: '墨夜深蓝', hex: '#162040', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },

  // ==================== D 区：紫色系 (26色 · 221标准) ====================
  { code: 'D01', name: '风信子浅紫', hex: '#C5CDF7', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D02', name: '长春花蓝紫', hex: '#8F9AE8', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D03', name: '鸢尾靛紫', hex: '#4F5AC7', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D04', name: '夜空深蓝紫', hex: '#2D3478', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D05', name: '兰花亮紫', hex: '#BE64BD', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D06', name: '薰衣草紫', hex: '#A67BE0', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D07', name: '紫罗兰深紫', hex: '#6E45B3', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D08', name: '香芋奶紫', hex: '#E1D2F5', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D09', name: '丁香柔紫', hex: '#CEB4EB', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D10', name: '暗葡萄紫', hex: '#4A2B73', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D11', name: '雾蓝薰衣草', hex: '#B9BCEB', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D12', name: '粉紫丁香', hex: '#DC9CD6', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D13', name: '梅子紫红', hex: '#B54B9E', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D14', name: '桑葚深紫', hex: '#88348F', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D15', name: '星空紫靛', hex: '#4C3B96', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D16', name: '月光极浅紫', hex: '#EAE3F7', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D17', name: '晴岚紫蓝', hex: '#C8D2F2', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D18', name: '紫水晶紫', hex: '#9D62C9', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D19', name: '桃花浅粉紫', hex: '#E8C5EB', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D20', name: '霓虹电光紫', hex: '#944AD4', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D21', name: '绛紫梅红', hex: '#7D357E', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D22', name: '烟灰紫', hex: '#645A8E', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D23', name: '雪青淡紫', hex: '#F1E9FA', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D24', name: '紫藤中紫', hex: '#8277C9', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D25', name: '黑加仑暗紫', hex: '#3C2359', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D26', name: '藕荷灰紫', hex: '#C9B2D9', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },

  // ==================== E 区：粉 / 洋红色系 (24色 · 221标准) ====================
  { code: 'E01', name: '蜜桃初粉', hex: '#FAD6CE', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E02', name: '樱花浅粉', hex: '#F9C5D9', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E03', name: '草莓奶粉', hex: '#F69EC0', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E04', name: '芭比亮粉', hex: '#F06A9F', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E05', name: '玫红桃粉', hex: '#EA4589', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E06', name: '火龙果洋红', hex: '#DB2B6F', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E07', name: '树莓深玫红', hex: '#AD1F5C', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E08', name: '奶糖淡粉', hex: '#FCE0E8', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E09', name: '紫桃亮粉', hex: '#E36EC4', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E10', name: '牡丹洋红', hex: '#C7388B', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E11', name: '水蜜桃淡粉', hex: '#FDE6DE', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E12', name: '泡泡糖粉', hex: '#F792B8', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E13', name: '覆盆子红粉', hex: '#C42466', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E14', name: '暖杏珊瑚粉', hex: '#F7B4A0', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E15', name: '樱瓣极浅粉', hex: '#FBE3E4', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E16', name: '云朵乳粉', hex: '#FDF0EE', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E17', name: '浅蔷薇粉', hex: '#F5CADC', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E18', name: '甜莓柔粉', hex: '#F3B4CC', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E19', name: '紫丁香粉', hex: '#F0C7E1', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E20', name: '干枯玫瑰粉', hex: '#DFACC0', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E21', name: '烟粉豆沙', hex: '#C98A9E', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E22', name: '暮光梅粉', hex: '#B86A8C', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E23', name: '复古藕荷粉', hex: '#A4647B', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E24', name: '霓虹樱桃粉', hex: '#F25293', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },

  // ==================== F 区：正红 / 棕红系 (25色 · 221标准) ====================
  { code: 'F01', name: '西柚珊瑚红', hex: '#F7937E', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F02', name: '西瓜水红', hex: '#F25C54', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F03', name: '番茄亮红', hex: '#E83E35', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F04', name: '朱砂橘红', hex: '#F04E23', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F05', name: '中国正红', hex: '#D92323', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F06', name: '铁锈陶红', hex: '#B84A32', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F07', name: '勃艮第酒红', hex: '#8F212B', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F08', name: '绯红石榴', hex: '#BA1F33', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F09', name: '山茶玫瑰红', hex: '#DE667B', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F10', name: '红砖赭红', hex: '#9E3E26', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F11', name: '深栗红棕', hex: '#6E2620', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F12', name: '草莓鲜红', hex: '#EB3B5A', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F13', name: '辣椒炽红', hex: '#E3422B', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F14', name: '浅珊瑚粉红', hex: '#F59CA3', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F15', name: '樱桃深红', hex: '#C72336', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F16', name: '鲑鱼浅红', hex: '#F6B2A6', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F17', name: '暖陶橘红', hex: '#E57A5C', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F18', name: '枫叶赤棕', hex: '#C45335', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F19', name: '车厘子暗红', hex: '#A63A4B', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F20', name: '灰玫瑰豆沙', hex: '#C2747B', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F21', name: '娇嫩桃红', hex: '#F27D8E', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F22', name: '复古砖粉', hex: '#D46A6A', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F23', name: '蔓越莓红', hex: '#B52D46', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F24', name: '黑樱桃绛红', hex: '#631A26', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F25', name: '朱红印泥', hex: '#D43528', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },

  // ==================== G 区：肤色 / 棕褐 / 大地色系 (21色 · 221标准) ====================
  { code: 'G01', name: '瓷白浅肤', hex: '#FCE5D2', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G02', name: '粉嫩肉肤', hex: '#F9D3BA', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G03', name: '自然暖肤', hex: '#F2BF99', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G04', name: '奶茶浅驼', hex: '#DEB38E', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G05', name: '烤杏仁棕', hex: '#DA9F64', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G06', name: '太妃糖棕', hex: '#CE8C52', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G07', name: '榛果暖棕', hex: '#9E6A43', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G08', name: '深焙咖啡', hex: '#593A27', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G09', name: '燕麦浅褐', hex: '#E3C39D', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G10', name: '焦糖土黄', hex: '#B87333', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G11', name: '沙丘浅卡其', hex: '#DEC99D', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G12', name: '秋叶浅棕', hex: '#CFA972', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G13', name: '肉桂大地棕', hex: '#AD7B4F', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G14', name: '胡桃木棕', hex: '#855C3E', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G15', name: '米浆乳白', hex: '#F5EFE0', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G16', name: '羊皮纸米', hex: '#EFE0C9', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G17', name: '黑巧克力', hex: '#4A372B', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G18', name: '暖玉象牙肤', hex: '#FBEBD8', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G19', name: '琥珀焦棕', hex: '#C67B39', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G20', name: '红木深棕', hex: '#7A4329', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G21', name: '拿铁灰棕', hex: '#B89474', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },

  // ==================== H 区：黑白灰无彩色系 (23色 · 221标准) ====================
  { code: 'H01', name: '纯白雪白', hex: '#FFFFFF', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H02', name: '云朵奶白', hex: '#F7F7F5', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H03', name: '浅银灰', hex: '#BFC2C7', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H04', name: '标准中灰', hex: '#8C9096', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H05', name: '石墨深灰', hex: '#595D63', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H06', name: '炭岩暗灰', hex: '#383B40', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H07', name: '曜石纯黑', hex: '#141416', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H08', name: '珍珠浅灰粉', hex: '#E8DFE2', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H09', name: '暖米浅灰', hex: '#E6E2DC', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H10', name: '鸽子暖灰', hex: '#D4D0CA', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H11', name: '水泥中浅灰', hex: '#BAB7B2', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H12', name: '杏仁米白', hex: '#F6F1E7', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H13', name: '亚麻暖米', hex: '#EAE2D0', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H14', name: '薄雾冷灰', hex: '#D0D6DC', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H15', name: '岩石冷灰', hex: '#9DA5AE', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H16', name: '玄墨黑灰', hex: '#26272B', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H17', name: '冰霜瓷白', hex: '#F0F3F6', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H18', name: '贝壳暖白', hex: '#FAF6EE', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H19', name: '月影极浅灰', hex: '#E2E6EA', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H20', name: '铅笔灰', hex: '#767B82', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H21', name: '淡灰褐', hex: '#C7C1B8', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H22', name: '铁青深灰', hex: '#4B5058', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H23', name: '暖棕深灰', hex: '#6B635B', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },

  // ==================== M 区：莫兰迪灰调色系 (15色 · 221标准) ====================
  { code: 'M01', name: '莫兰迪浅灰绿', hex: '#C6D1C3', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M02', name: '莫兰迪豆沙绿', hex: '#94A690', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M03', name: '莫兰迪青灰蓝', hex: '#7A8E99', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M04', name: '莫兰迪燕麦卡其', hex: '#D8CFC2', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M05', name: '莫兰迪苔原灰', hex: '#B4B09A', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M06', name: '莫兰迪枯茶褐', hex: '#A89B84', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M07', name: '莫兰迪灰藕荷', hex: '#C9B8B4', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M08', name: '莫兰迪暗玫瑰', hex: '#A48288', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M09', name: '莫兰迪暖沙棕', hex: '#AD967F', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M10', name: '莫兰迪烟熏紫', hex: '#B39EB5', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M11', name: '莫兰迪灰丁香', hex: '#94839E', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M12', name: '莫兰迪深焙棕', hex: '#63534A', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M13', name: '莫兰迪陶土粉', hex: '#C99684', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M14', name: '莫兰迪锈砖红', hex: '#AE6F5E', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M15', name: '莫兰迪冷松灰', hex: '#889491', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },

  // ==================== 291 色扩展纯色：皮肤渐变 G22-G27 (6色) ====================
  { code: 'G22', name: '冷象牙瓷肤', hex: '#FDF2E9', series: '291', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G23', name: '柔光蜜桃肤', hex: '#FADAC6', series: '291', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G24', name: '暖阳小麦肤', hex: '#E8B68F', series: '291', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G25', name: '古铜健康肤', hex: '#C68E64', series: '291', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G26', name: '摩卡阴影棕', hex: '#8D5B3E', series: '291', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G27', name: '深焙浓缩褐', hex: '#3D261A', series: '291', zone: 'G', category: '棕肤', isSpecialEffect: false },

  // ==================== 291 色扩展纯色：莫兰迪高阶灰调 M16-M21 (6色) ====================
  { code: 'M16', name: '莫兰迪雾蓝灰', hex: '#9FB3C2', series: '291', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M17', name: '莫兰迪烟霞粉', hex: '#D8B9BC', series: '291', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M18', name: '莫兰迪鼠尾草', hex: '#A5B8A5', series: '291', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M19', name: '莫兰迪冰川灰', hex: '#BCC6CB', series: '291', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M20', name: '莫兰迪干枯梅', hex: '#8B6C79', series: '291', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M21', name: '莫兰迪深青岩', hex: '#586A6E', series: '291', zone: 'M', category: '莫兰迪', isSpecialEffect: false },

  // ==================== P 区：珠光效果色 (16色 · 291扩展 · 特殊效果) ====================
  { code: 'P01', name: '珠光贝壳白', hex: '#F4F3EE', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P02', name: '珠光银月灰', hex: '#C6CBD1', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P03', name: '珠光香槟金', hex: '#E9D29B', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P04', name: '珠光鎏金黄', hex: '#D9AE4E', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P05', name: '珠光落日橙', hex: '#E88E5A', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P06', name: '珠光玫瑰金', hex: '#DDA2A4', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P07', name: '珠光樱花粉', hex: '#F1B4C8', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P08', name: '珠光红宝石', hex: '#C74458', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P09', name: '珠光丁香紫', hex: '#C6AEDB', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P10', name: '珠光星云紫', hex: '#8867B8', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P11', name: '珠光冰海蓝', hex: '#8BC9E8', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P12', name: '珠光深海蓝', hex: '#3D6FA8', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P13', name: '珠光人鱼青', hex: '#6BC9BD', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P14', name: '珠光翡翠绿', hex: '#52A875', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P15', name: '珠光古铜棕', hex: '#9E7354', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P16', name: '珠光曜石黑', hex: '#3C3F47', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },

  // ==================== Q 区：温变效果色 (6色 · 291扩展 · 特殊效果) ====================
  { code: 'Q01', name: '温变粉转白', hex: '#F39CB8', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q02', name: '温变蓝转白', hex: '#6AB8EA', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q03', name: '温变紫转粉', hex: '#9E77C9', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q04', name: '温变绿转黄', hex: '#6BC47D', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q05', name: '温变橙转黄', hex: '#F48A4E', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q06', name: '温变黑转灰', hex: '#4B4E57', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },

  // ==================== R 区：果冻半透效果色 (14色 · 291扩展 · 特殊效果) ====================
  { code: 'R01', name: '果冻草莓红', hex: '#EC6374', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R02', name: '果冻橘子橙', hex: '#F69A52', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R03', name: '果冻柠檬黄', hex: '#F7E06E', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R04', name: '果冻青提绿', hex: '#88D47C', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R05', name: '果冻薄荷青', hex: '#72D4C8', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R06', name: '果冻苏打蓝', hex: '#69B6EB', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R07', name: '果冻蓝莓紫', hex: '#7C86D4', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R08', name: '果冻葡萄紫', hex: '#B47AD1', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R09', name: '果冻水蜜桃', hex: '#F7A8BE', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R10', name: '果冻西柚粉', hex: '#F28A84', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R11', name: '果冻琥珀茶', hex: '#D19A63', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R12', name: '果冻可乐棕', hex: '#855A44', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R13', name: '果冻烟灰黑', hex: '#666A73', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R14', name: '果冻荔枝乳白', hex: '#EFECE6', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },

  // ==================== T 区：冰透全透明效果色 (6色 · 291扩展 · 特殊效果) ====================
  { code: 'T01', name: '水晶全透明', hex: '#EDF2F5', series: '291', zone: 'T', category: '特殊效果', isSpecialEffect: true, effectType: '透明' },
  { code: 'T02', name: '冰透浅樱粉', hex: '#F7D7E2', series: '291', zone: 'T', category: '特殊效果', isSpecialEffect: true, effectType: '透明' },
  { code: 'T03', name: '冰透海盐蓝', hex: '#CBE9F5', series: '291', zone: 'T', category: '特殊效果', isSpecialEffect: true, effectType: '透明' },
  { code: 'T04', name: '冰透青柠绿', hex: '#D3F0CE', series: '291', zone: 'T', category: '特殊效果', isSpecialEffect: true, effectType: '透明' },
  { code: 'T05', name: '冰透蜂蜜黄', hex: '#F8EDBD', series: '291', zone: 'T', category: '特殊效果', isSpecialEffect: true, effectType: '透明' },
  { code: 'T06', name: '冰透水晶紫', hex: '#DFD2F2', series: '291', zone: 'T', category: '特殊效果', isSpecialEffect: true, effectType: '透明' },

  // ==================== Y 区：夜光蓄光效果色 (8色 · 291扩展 · 特殊效果) ====================
  { code: 'Y01', name: '夜光萤火绿', hex: '#D4F5A4', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y02', name: '夜光星河蓝', hex: '#A9E4F5', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y03', name: '夜光樱桃粉', hex: '#F5B8CC', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y04', name: '夜光暖阳黄', hex: '#F7EC99', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y05', name: '夜光蜜橘橙', hex: '#F7BE8B', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y06', name: '夜光梦境紫', hex: '#CDB8F0', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y07', name: '夜光冰薄荷', hex: '#B4F0DC', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y08', name: '夜光月光白', hex: '#E8F2E4', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },

  // ==================== ZG 区：光变 / 幻彩效果色 (8色 · 291扩展 · 特殊效果) ====================
  { code: 'ZG01', name: '光变紫霞粉', hex: '#E3B8DB', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG02', name: '光变晴空蓝', hex: '#B5D4F2', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG03', name: '光变朝阳橘', hex: '#F5C4A0', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG04', name: '光变初春绿', hex: '#C6E6B8', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG05', name: '光变极光紫', hex: '#BEAEE8', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG06', name: '光变玫瑰红', hex: '#E8A5B4', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG07', name: '光变香槟金', hex: '#EDE0B5', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG08', name: '光变幻彩银', hex: '#D8DDE6', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' }
]

export const ALL_BEAD_COLORS: readonly BeadColor[] = RAW_BEAD_PALETTE.map((raw) => {
  const rgb = hexToRgb(raw.hex)
  const lab = rgbToLab(rgb[0], rgb[1], rgb[2])
  const textColor = getContrastTextColor(rgb[0], rgb[1], rgb[2])
  return {
    ...raw,
    rgb,
    lab,
    textColor
  }
})

export const BEAD_COLORS_221: readonly BeadColor[] = ALL_BEAD_COLORS.filter(
  (c) => c.series === '221'
)

export const BEAD_COLORS_291: readonly BeadColor[] = ALL_BEAD_COLORS

export const BEAD_COLOR_MAP: ReadonlyMap<string, BeadColor> = new Map(
  ALL_BEAD_COLORS.map((c) => [c.code, c])
)

export const BEAD_ZONES: readonly BeadZone[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'M',
  'P',
  'Q',
  'R',
  'T',
  'Y',
  'ZG'
]

export const BEAD_CATEGORIES: readonly BeadCategory[] = [
  '黄橙',
  '绿色',
  '蓝色',
  '紫色',
  '粉红',
  '正红',
  '棕肤',
  '黑白灰',
  '莫兰迪',
  '特殊效果'
]

export const ZONE_LABELS: Record<BeadZone, string> = {
  A: 'A 黄橙',
  B: 'B 绿色',
  C: 'C 蓝色',
  D: 'D 紫色',
  E: 'E 粉红',
  F: 'F 正红',
  G: 'G 棕肤',
  H: 'H 黑白灰',
  M: 'M 莫兰迪',
  P: 'P 珠光',
  Q: 'Q 温变',
  R: 'R 果冻',
  T: 'T 透明',
  Y: 'Y 夜光',
  ZG: 'ZG 光变'
}

export function getBeadByCode(code: string | null | undefined): BeadColor | undefined {
  if (!code) return undefined
  return BEAD_COLOR_MAP.get(code)
}

/**
 * Returns the active palette colors according to series lock (221 / 291)
 * and whether special-effect beads should be excluded (e.g. for Delta E matching).
 */
export function getActivePalette(
  series: PaletteSeries,
  excludeSpecialEffects = false
): BeadColor[] {
  const base = series === '221' ? BEAD_COLORS_221 : BEAD_COLORS_291
  if (!excludeSpecialEffects) return [...base]
  return base.filter((c) => !c.isSpecialEffect)
}

/**
 * Natural Mard code comparator (A01 < A02 < ... < A26 < B01 < ... < ZG08)
 */
export function compareBeadCodes(a: string, b: string): number {
  const ma = /^([A-Z]+)(\d+)$/.exec(a)
  const mb = /^([A-Z]+)(\d+)$/.exec(b)
  if (!ma || !mb) return a.localeCompare(b)
  const zoneCmp = ma[1].localeCompare(mb[1])
  if (zoneCmp !== 0) return zoneCmp
  return parseInt(ma[2], 10) - parseInt(mb[2], 10)
}
