import type {
  BeadCategory,
  BeadColor,
  BeadZone,
  PaletteKit,
  PaletteSeries,
  RawBeadColor
} from '../types/bead'
import { deltaE2000, getContrastTextColor, hexToRgb, rgbToLab } from '../utils/colorScience'

/**
 * 国内融合豆（Mard 规范）社区实测校准版 221 色 + 291 色全套标准色卡数据
 * 依据国内主流 Mard 221 (Alfonse/豆豆工坊校准) & Mard 291 完整开源色表核对生成：
 *
 * 标准 221 色分布：
 * - A 区（黄/橙色系）：A01–A26 (26)
 * - B 区（绿色系）：B01–B32 (32)
 * - C 区（蓝色系）：C01–C29 (29)
 * - D 区（紫色系）：D01–D26 (26)
 * - E 区（粉/洋红色系）：E01–E24 (24)
 * - F 区（正红/棕红系）：F01–F25 (25)
 * - G 区（肤色/棕褐/大地色系）：G01–G21 (21)
 * - H 区（黑白灰无彩色系）：H01–H23 (23，注：H01 为透明白，H02 为纯白色 #FFFFFF，H07 为纯黑)
 * - M 区（莫兰迪灰调色系）：M01–M15 (15)
 * 小计：221 色
 *
 * 291 色扩展补充 (+70 色)：
 * - P 区（珠光）：P01–P23 (23)
 * - Q 区（温变）：Q01–Q05 (5)
 * - R 区（果冻）：R01–R28 (28)
 * - T 区（全透明）：T01 (1)
 * - Y 区（夜光）：Y01–Y05 (5)
 * - ZG 区（光变/珠光莫兰迪）：ZG01–ZG08 (8)
 * 合计：291 色
 */
const RAW_BEAD_PALETTE: RawBeadColor[] = [
  // ==================== A 区 (黄橙) ====================
  { code: 'A01', name: '极浅柠檬黄', hex: '#FAF5CD', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A02', name: '极浅柠檬黄', hex: '#FCFED6', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A03', name: '浅柠檬黄', hex: '#FCFF92', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A04', name: '柠檬黄', hex: '#F7EC5C', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A05', name: '柠檬黄', hex: '#F0D83A', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A06', name: '橙橘', hex: '#FDA951', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A07', name: '橙橘', hex: '#FA8C4F', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A08', name: '柠檬黄', hex: '#FBDA4D', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A09', name: '橙橘', hex: '#F79D5F', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A10', name: '橙橘', hex: '#F47E38', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A11', name: '浅米黄', hex: '#FEDB99', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A12', name: '浅橙橘', hex: '#FDA276', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A13', name: '浅金黄', hex: '#FEC667', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A14', name: '红', hex: '#F75842', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A15', name: '柠檬黄', hex: '#FBF65E', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A16', name: '浅柠檬黄', hex: '#FEFF97', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A17', name: '浅金黄', hex: '#FDE173', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A18', name: '浅橙橘', hex: '#FCBF80', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A19', name: '浅粉红', hex: '#FD7E77', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A20', name: '浅金黄', hex: '#F9D666', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A21', name: '浅金黄', hex: '#FAE393', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A22', name: '浅柠檬黄', hex: '#EDF878', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A23', name: '浅暖肤', hex: '#E4C8BA', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A24', name: '浅柠檬黄', hex: '#F3F6A9', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A25', name: '浅柠檬黄', hex: '#FDF785', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  { code: 'A26', name: '金黄', hex: '#FFC734', series: '221', zone: 'A', category: '黄橙', isSpecialEffect: false },
  // ==================== B 区 (绿色) ====================
  { code: 'B01', name: '柠檬黄', hex: '#DFF13B', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B02', name: '绿', hex: '#64F343', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B03', name: '浅绿', hex: '#A1F586', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B04', name: '绿', hex: '#5FDF34', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B05', name: '绿', hex: '#39E158', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B06', name: '绿', hex: '#64E0A4', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B07', name: '青绿', hex: '#3EAE7C', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B08', name: '深绿', hex: '#1D9B54', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B09', name: '暗绿', hex: '#2A5037', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B10', name: '浅青绿', hex: '#9AD1BA', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B11', name: '深黄绿', hex: '#627032', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B12', name: '暗绿', hex: '#1A6E3D', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B13', name: '浅黄绿', hex: '#C8E87D', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B14', name: '黄绿', hex: '#ABE84F', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B15', name: '暗灰调绿', hex: '#305335', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B16', name: '浅黄绿', hex: '#C0ED9C', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B17', name: '黄绿', hex: '#9EB33E', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B18', name: '柠檬黄', hex: '#E6ED4F', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B19', name: '深青绿', hex: '#26B78E', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B20', name: '极浅绿', hex: '#CBECCF', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B21', name: '暗天蓝', hex: '#18616A', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B22', name: '暗青绿', hex: '#0A4241', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B23', name: '暗黄绿', hex: '#343B1A', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B24', name: '浅黄绿', hex: '#E8FAA6', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B25', name: '深灰调青绿', hex: '#4E846D', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B26', name: '深驼棕', hex: '#907C35', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B27', name: '浅黄绿', hex: '#D0E0AF', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B28', name: '浅绿', hex: '#9EE5BB', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B29', name: '黄绿', hex: '#C6DF5F', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B30', name: '浅黄绿', hex: '#E3FBB1', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B31', name: '浅绿', hex: '#B4E691', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  { code: 'B32', name: '黄绿', hex: '#92AD60', series: '221', zone: 'B', category: '绿色', isSpecialEffect: false },
  // ==================== C 区 (蓝色) ====================
  { code: 'C01', name: '极浅黄绿', hex: '#F0FEE4', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C02', name: '浅青绿', hex: '#ABF8FE', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C03', name: '浅天蓝', hex: '#A2E0F7', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C04', name: '天蓝', hex: '#44CDFB', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C05', name: '深天蓝', hex: '#06AADF', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C06', name: '天蓝', hex: '#54A7E9', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C07', name: '天蓝', hex: '#3977CA', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C08', name: '深蓝', hex: '#0F52BD', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C09', name: '蓝', hex: '#3349C3', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C10', name: '天蓝', hex: '#3CBCE3', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C11', name: '青绿', hex: '#2ADED3', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C12', name: '暗天蓝', hex: '#1E334E', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C13', name: '极浅天蓝', hex: '#CDE7FE', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C14', name: '极浅青绿', hex: '#D5FCF7', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C15', name: '青绿', hex: '#21C5C4', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C16', name: '深天蓝', hex: '#1858A2', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C17', name: '天蓝', hex: '#02D1F3', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C18', name: '暗天蓝', hex: '#213244', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C19', name: '深天蓝', hex: '#18869D', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C20', name: '深天蓝', hex: '#1A70A9', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C21', name: '极浅天蓝', hex: '#BCDDFC', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C22', name: '天蓝', hex: '#6BB1BB', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C23', name: '极浅天蓝', hex: '#C8E2FD', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C24', name: '浅天蓝', hex: '#7EC5F9', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C25', name: '浅青绿', hex: '#A9E8E0', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C26', name: '天蓝', hex: '#42ADCF', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C27', name: '极浅蓝', hex: '#D0DEF9', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C28', name: '浅蓝', hex: '#BDCEE8', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  { code: 'C29', name: '深蓝', hex: '#364A89', series: '221', zone: 'C', category: '蓝色', isSpecialEffect: false },
  // ==================== D 区 (紫色) ====================
  { code: 'D01', name: '浅蓝', hex: '#ACB7EF', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D02', name: '蓝', hex: '#868DD3', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D03', name: '深蓝', hex: '#3554AF', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D04', name: '深蓝', hex: '#162D7B', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D05', name: '紫粉', hex: '#B34EC6', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D06', name: '紫', hex: '#B37BDC', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D07', name: '紫', hex: '#8758A9', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D08', name: '极浅紫', hex: '#E3D2FE', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D09', name: '极浅紫', hex: '#D5B9F4', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D10', name: '暗紫', hex: '#301A49', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D11', name: '浅蓝', hex: '#BEB9E2', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D12', name: '浅紫粉', hex: '#DC99CE', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D13', name: '深紫粉', hex: '#B5038D', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D14', name: '深紫粉', hex: '#862993', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D15', name: '深蓝', hex: '#2F1F8C', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D16', name: '极浅蓝', hex: '#E2E4F0', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D17', name: '极浅蓝', hex: '#C7D3F9', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D18', name: '紫', hex: '#9A64B8', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D19', name: '浅灰调紫粉', hex: '#D8C2D9', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D20', name: '深紫粉', hex: '#9A35AD', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D21', name: '深紫粉', hex: '#940595', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D22', name: '深蓝', hex: '#38389A', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D23', name: '极浅紫', hex: '#EADBF8', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D24', name: '蓝', hex: '#768AE1', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D25', name: '蓝', hex: '#4950C2', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  { code: 'D26', name: '极浅紫', hex: '#D6C6EB', series: '221', zone: 'D', category: '紫色', isSpecialEffect: false },
  // ==================== E 区 (粉红) ====================
  { code: 'E01', name: '极浅橙橘', hex: '#F6D4CB', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E02', name: '极浅玫粉', hex: '#FCC1DD', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E03', name: '极浅紫粉', hex: '#F6BDE8', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E04', name: '玫粉', hex: '#E8649E', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E05', name: '玫粉', hex: '#F0569F', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E06', name: '玫粉', hex: '#EB4172', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E07', name: '玫粉', hex: '#C53674', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E08', name: '极浅玫粉', hex: '#FDDBE9', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E09', name: '紫粉', hex: '#E376C7', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E10', name: '玫粉', hex: '#D13B95', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E11', name: '极浅粉红', hex: '#F7DAD4', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E12', name: '浅玫粉', hex: '#F693BF', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E13', name: '深玫粉', hex: '#B5026A', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E14', name: '极浅橙橘', hex: '#FAD4BF', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E15', name: '极浅粉红', hex: '#F5C9CA', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E16', name: '极浅米黄', hex: '#FBF4EC', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E17', name: '极浅玫粉', hex: '#F7E3EC', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E18', name: '极浅玫粉', hex: '#F9C8DB', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E19', name: '极浅玫粉', hex: '#F6BBD1', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E20', name: '浅灰调玫粉', hex: '#D7C6CE', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E21', name: '浅灰调红', hex: '#C09DA4', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E22', name: '灰调玫粉', hex: '#B38C9F', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E23', name: '灰调玫粉', hex: '#937D8A', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  { code: 'E24', name: '浅紫粉', hex: '#DEBEE5', series: '221', zone: 'E', category: '粉红', isSpecialEffect: false },
  // ==================== F 区 (正红) ====================
  { code: 'F01', name: '浅粉红', hex: '#FE9381', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F02', name: '红', hex: '#F63D4B', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F03', name: '红', hex: '#EE4E3E', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F04', name: '红', hex: '#FB2A40', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F05', name: '深红', hex: '#E10328', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F06', name: '深红', hex: '#913635', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F07', name: '深红', hex: '#911932', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F08', name: '深红', hex: '#BB0126', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F09', name: '红', hex: '#E0677A', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F10', name: '深棕褐', hex: '#874628', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F11', name: '暗红', hex: '#592323', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F12', name: '红', hex: '#F3536B', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F13', name: '红', hex: '#F45C45', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F14', name: '浅粉红', hex: '#FCADB2', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F15', name: '深红', hex: '#D50527', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F16', name: '浅橙橘', hex: '#F8C0A9', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F17', name: '浅橙橘', hex: '#E89B7D', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F18', name: '橙橘', hex: '#D07F4A', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F19', name: '红', hex: '#BE454A', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F20', name: '红', hex: '#C69495', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F21', name: '浅粉红', hex: '#F2B8C6', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F22', name: '极浅粉红', hex: '#F7C3D0', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F23', name: '红', hex: '#ED806C', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F24', name: '浅玫粉', hex: '#E09DAF', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  { code: 'F25', name: '红', hex: '#E84854', series: '221', zone: 'F', category: '正红', isSpecialEffect: false },
  // ==================== G 区 (棕肤) ====================
  { code: 'G01', name: '极浅橙橘', hex: '#FFE4D3', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G02', name: '浅橙橘', hex: '#FCC6AC', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G03', name: '浅橙橘', hex: '#F1C4A5', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G04', name: '浅橙橘', hex: '#DCB387', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G05', name: '金黄', hex: '#E7B34E', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G06', name: '金黄', hex: '#E3A014', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G07', name: '深棕褐', hex: '#985C3A', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G08', name: '深棕褐', hex: '#713D2F', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G09', name: '浅橙橘', hex: '#E4B685', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G10', name: '橙橘', hex: '#DA8C42', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G11', name: '浅金黄', hex: '#DAC898', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G12', name: '浅橙橘', hex: '#FEC993', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G13', name: '暖肤', hex: '#B2714B', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G14', name: '深棕褐', hex: '#8B684C', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G15', name: '极浅柠檬黄', hex: '#F6F8E3', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G16', name: '极浅橙橘', hex: '#F2D8C1', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G17', name: '深灰调红', hex: '#77544E', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G18', name: '极浅橙橘', hex: '#FFE3D5', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G19', name: '橙橘', hex: '#DD7D41', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G20', name: '深红', hex: '#A5452F', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  { code: 'G21', name: '暖肤', hex: '#B38561', series: '221', zone: 'G', category: '棕肤', isSpecialEffect: false },
  // ==================== H 区 (黑白灰) ====================
  { code: 'H01', name: '透明白', hex: '#FBFBFB', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: true, effectType: '透明' },
  { code: 'H02', name: '纯白色', hex: '#FFFFFF', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H03', name: '浅银灰', hex: '#B4B4B4', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H04', name: '中灰', hex: '#878787', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H05', name: '深石墨灰', hex: '#464648', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H06', name: '炭黑灰', hex: '#2C2C2C', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H07', name: '纯黑色', hex: '#010101', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H08', name: '极浅灰调玫粉', hex: '#E7D6DC', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H09', name: '浅银灰', hex: '#EFEDEE', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H10', name: '浅银灰', hex: '#EBEBEB', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H11', name: '浅灰', hex: '#CDCDCD', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H12', name: '极浅橙橘', hex: '#FDF6EE', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H13', name: '极浅灰调玫粉', hex: '#F4EDF1', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H14', name: '浅灰调青绿', hex: '#CED7D4', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H15', name: '浅灰', hex: '#9AA6A6', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H16', name: '暗灰调红', hex: '#1B1213', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H17', name: '浅银灰', hex: '#F0EEEF', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H18', name: '极浅黄绿', hex: '#FCFFF6', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H19', name: '极浅米黄', hex: '#F2EEE5', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H20', name: '中灰', hex: '#96A09F', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H21', name: '极浅黄绿', hex: '#F8FBE6', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H22', name: '浅灰调蓝', hex: '#CACAD2', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  { code: 'H23', name: '中灰', hex: '#9B9C94', series: '221', zone: 'H', category: '黑白灰', isSpecialEffect: false },
  // ==================== M 区 (莫兰迪) ====================
  { code: 'M01', name: '莫兰迪浅灰调绿', hex: '#BBC6B6', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M02', name: '莫兰迪中灰', hex: '#909994', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M03', name: '莫兰迪灰调天蓝', hex: '#697E81', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M04', name: '莫兰迪浅米黄', hex: '#E0D4BC', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M05', name: '莫兰迪浅灰调柠檬黄', hex: '#D1CCAF', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M06', name: '莫兰迪灰调柠檬黄', hex: '#B0AA86', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M07', name: '莫兰迪灰调金黄', hex: '#B0A796', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M08', name: '莫兰迪灰调红', hex: '#AE8082', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M09', name: '莫兰迪灰调金黄', hex: '#A68862', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M10', name: '莫兰迪浅灰调玫粉', hex: '#C4B3BB', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M11', name: '莫兰迪灰调紫粉', hex: '#9D7693', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M12', name: '莫兰迪深灰调红', hex: '#644B51', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M13', name: '莫兰迪橙橘', hex: '#C79266', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M14', name: '莫兰迪红', hex: '#C27563', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  { code: 'M15', name: '莫兰迪中灰', hex: '#747D7A', series: '221', zone: 'M', category: '莫兰迪', isSpecialEffect: false },
  // ==================== P 区 (特殊效果) ====================
  { code: 'P01', name: '珠光纯白', hex: '#F9F9F9', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P02', name: '珠光浅灰', hex: '#ABABAB', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P03', name: '珠光浅绿', hex: '#B6DBAF', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P04', name: '珠光浅粉红', hex: '#FEA2A3', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P05', name: '珠光橙橘', hex: '#EB903F', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P06', name: '珠光青绿', hex: '#63CEA2', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P07', name: '珠光橙橘', hex: '#E79273', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P08', name: '珠光柠檬黄', hex: '#ECDB59', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P09', name: '珠光浅银灰', hex: '#DBD9DA', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P10', name: '珠光极浅紫', hex: '#DBC7EA', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P11', name: '珠光极浅米黄', hex: '#F1E9D4', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P12', name: '珠光极浅灰调天蓝', hex: '#E9EDEE', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P13', name: '珠光浅天蓝', hex: '#ADCBF1', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P14', name: '珠光深天蓝', hex: '#337BAD', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P15', name: '珠光灰调绿', hex: '#668575', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P16', name: '珠光金黄', hex: '#FDC24E', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P17', name: '珠光金黄', hex: '#FDA42E', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P18', name: '珠光浅橙橘', hex: '#FEBDA7', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P19', name: '珠光极浅玫粉', hex: '#FFDEE9', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P20', name: '珠光极浅玫粉', hex: '#FCBFD1', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P21', name: '珠光浅粉红', hex: '#E8BEC2', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P22', name: '珠光浅粉红', hex: '#DFAAA4', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  { code: 'P23', name: '珠光灰调红', hex: '#A3656A', series: '291', zone: 'P', category: '特殊效果', isSpecialEffect: true, effectType: '珠光' },
  // ==================== Q 区 (特殊效果) ====================
  { code: 'Q01', name: '温变浅紫粉', hex: '#F2A5E8', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q02', name: '温变浅柠檬黄', hex: '#E9EC91', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q03', name: '温变柠檬黄', hex: '#FFFF00', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q04', name: '温变极浅紫粉', hex: '#FFEBFA', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  { code: 'Q05', name: '温变天蓝', hex: '#76CEDE', series: '291', zone: 'Q', category: '特殊效果', isSpecialEffect: true, effectType: '温变' },
  // ==================== R 区 (特殊效果) ====================
  { code: 'R01', name: '果冻深红', hex: '#D40E1F', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R02', name: '果冻玫粉', hex: '#F13484', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R03', name: '果冻橙橘', hex: '#FB852B', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R04', name: '果冻柠檬黄', hex: '#F8ED33', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R05', name: '果冻绿', hex: '#32C958', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R06', name: '果冻深青绿', hex: '#1EBA93', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R07', name: '果冻深天蓝', hex: '#1D779C', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R08', name: '果冻深蓝', hex: '#1960C8', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R09', name: '果冻紫', hex: '#945AB1', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R10', name: '果冻柠檬黄', hex: '#F8DA54', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R11', name: '果冻极浅紫粉', hex: '#FCECF7', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R12', name: '果冻浅银灰', hex: '#D8D4D3', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R13', name: '果冻深灰', hex: '#56534E', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R14', name: '果冻浅青绿', hex: '#A3E7DC', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R15', name: '果冻浅天蓝', hex: '#78CEE7', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R16', name: '果冻青绿', hex: '#3FCDCE', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R17', name: '果冻深灰调青绿', hex: '#4E8379', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R18', name: '果冻绿', hex: '#7DCA9C', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R19', name: '果冻黄绿', hex: '#C8E664', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R20', name: '果冻浅暖肤', hex: '#E3CCBA', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R21', name: '果冻深棕褐', hex: '#A17140', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R22', name: '果冻深红', hex: '#6B372C', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R23', name: '果冻浅金黄', hex: '#F6BB6F', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R24', name: '果冻极浅粉红', hex: '#F3C6C0', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R25', name: '果冻红', hex: '#C76A62', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R26', name: '果冻浅紫粉', hex: '#D093BC', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R27', name: '果冻浅玫粉', hex: '#E58EAE', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  { code: 'R28', name: '果冻紫', hex: '#9F85CF', series: '291', zone: 'R', category: '特殊效果', isSpecialEffect: true, effectType: '果冻' },
  // ==================== T 区 (特殊效果) ====================
  { code: 'T01', name: '全透明', hex: '#FCFDFF', series: '291', zone: 'T', category: '特殊效果', isSpecialEffect: true, effectType: '透明' },
  // ==================== Y 区 (特殊效果) ====================
  { code: 'Y01', name: '夜光浅玫粉', hex: '#FF6FB7', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y02', name: '夜光浅橙橘', hex: '#FDB583', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y03', name: '夜光浅黄绿', hex: '#D8FCA4', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y04', name: '夜光浅天蓝', hex: '#91DAFB', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  { code: 'Y05', name: '夜光浅紫粉', hex: '#E987EA', series: '291', zone: 'Y', category: '特殊效果', isSpecialEffect: true, effectType: '夜光' },
  // ==================== ZG 区 (特殊效果) ====================
  { code: 'ZG01', name: '光变浅粉红', hex: '#DAABB3', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG02', name: '光变浅橙橘', hex: '#D6AA87', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG03', name: '光变柠檬黄', hex: '#C1BD8D', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG04', name: '光变灰调绿', hex: '#96B69F', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG05', name: '光变蓝', hex: '#849DC6', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG06', name: '光变浅天蓝', hex: '#94BFE2', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG07', name: '光变浅紫粉', hex: '#E2A9D2', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
  { code: 'ZG08', name: '光变灰调紫', hex: '#AB91C0', series: '291', zone: 'ZG', category: '特殊效果', isSpecialEffect: true, effectType: '光变' },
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

export const KIT_24_CODES: readonly string[] = [
  'A01', 'A04', 'A07',
  'B03', 'B05', 'B08',
  'C03', 'C05', 'C08',
  'D06', 'D08',
  'E02', 'E04',
  'F02', 'F05',
  'G01', 'G03', 'G05', 'G07', 'G08',
  'H01', 'H02', 'H04', 'H07'
]

export const KIT_48_CODES: readonly string[] = [
  ...KIT_24_CODES,
  'A03', 'A06', 'A10',
  'B01', 'B02', 'B07',
  'C02', 'C04', 'C07',
  'D01', 'D03', 'D07',
  'E01', 'E06', 'E08',
  'F01', 'F04', 'F08',
  'G02', 'G10',
  'H03', 'H05', 'H06',
  'M04'
]

export const KIT_72_CODES: readonly string[] = [
  ...KIT_48_CODES,
  'A02', 'A05', 'A08',
  'B04', 'B06', 'B09', 'B10',
  'C01', 'C06', 'C09',
  'D02', 'D05', 'D09',
  'E03', 'E05', 'E07',
  'F03', 'F06', 'F07',
  'G04', 'G06', 'G09',
  'H10',
  'M01'
]

export const KIT_96_CODES: readonly string[] = [
  ...KIT_72_CODES,
  'A09', 'A11', 'A12',
  'B11', 'B12', 'B13',
  'C10', 'C11', 'C12',
  'D04', 'D10', 'D11',
  'E09', 'E10', 'E11',
  'F09', 'F10', 'F11',
  'G11', 'G12', 'G13',
  'H08', 'H11',
  'M02'
]

export const KIT_120_CODES: readonly string[] = [
  ...KIT_96_CODES,
  'A13', 'A14', 'A15',
  'B14', 'B15', 'B16',
  'C13', 'C14', 'C15',
  'D12', 'D13', 'D14',
  'E12', 'E13', 'E14',
  'F12', 'F13', 'F14',
  'G14', 'G15',
  'H09', 'H12',
  'M03', 'M05'
]

export const KIT_144_CODES: readonly string[] = [
  ...KIT_120_CODES,
  'A16', 'A17', 'A18',
  'B17', 'B18', 'B19',
  'C16', 'C17', 'C18',
  'D15', 'D16', 'D17',
  'E15', 'E16', 'E17',
  'F15', 'F16', 'F17',
  'G16', 'G17',
  'H14', 'H15',
  'M06', 'M08'
]

const KIT_CODE_SETS: Partial<Record<PaletteKit, ReadonlySet<string>>> = {
  '24': new Set(KIT_24_CODES),
  '48': new Set(KIT_48_CODES),
  '72': new Set(KIT_72_CODES),
  '96': new Set(KIT_96_CODES),
  '120': new Set(KIT_120_CODES),
  '144': new Set(KIT_144_CODES)
}

export const PALETTE_KIT_OPTIONS: ReadonlyArray<{ value: PaletteKit; label: string; short: string }> = [
  { value: '24', label: '迷你 24色', short: '24色' },
  { value: '48', label: '入门 48色', short: '48色' },
  { value: '72', label: '进阶 72色', short: '72色' },
  { value: '96', label: '常用 96色', short: '96色' },
  { value: '120', label: '标准 120色', short: '120色' },
  { value: '144', label: '大盒 144色', short: '144色' },
  { value: '221', label: '全色 221色', short: '221色' },
  { value: '291', label: '全量 291色', short: '291色' }
]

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
 * Returns the active palette colors filtered by starter kit (48/72/96/144/221/291),
 * optional special-effect exclusion, and optional out-of-stock code exclusion.
 */
export function getPaletteByKit(
  kit: PaletteKit,
  excludeSpecialEffects = false,
  outOfStockCodes?: ReadonlySet<string>
): BeadColor[] {
  let base: readonly BeadColor[]
  if (kit === '291') {
    base = BEAD_COLORS_291
  } else if (kit === '221') {
    base = BEAD_COLORS_221
  } else {
    const allowed = KIT_CODE_SETS[kit]
    base = allowed ? BEAD_COLORS_221.filter((c) => allowed.has(c.code)) : BEAD_COLORS_221
  }

  return base.filter((c) => {
    if (excludeSpecialEffects && c.isSpecialEffect) return false
    if (outOfStockCodes && outOfStockCodes.has(c.code)) return false
    return true
  })
}

export interface SubstituteCandidate {
  color: BeadColor
  deltaE: number
}

/**
 * Finds the top visually closest substitute bead colors using CIEDE2000.
 */
export function findClosestSubstitutes(
  sourceCode: string,
  candidates: readonly BeadColor[],
  limit = 6
): SubstituteCandidate[] {
  const source = BEAD_COLOR_MAP.get(sourceCode)
  if (!source) return []
  const scored: SubstituteCandidate[] = []
  for (const cand of candidates) {
    if (cand.code === sourceCode) continue
    scored.push({
      color: cand,
      deltaE: deltaE2000(source.lab, cand.lab)
    })
  }
  scored.sort((a, b) => a.deltaE - b.deltaE)
  return scored.slice(0, limit)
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
