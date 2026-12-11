class_name Pal
extends RefCounted
## Every flat colour of 「町から市へ」 (same table as palette.js). Japanese colour names are part of the art direction;
## zoning colours follow MLIT 都市計画図 用途地域慣例色. Values are sRGB; lin() gives the linear colour for shaders.

const WAKANAE := Color("#a9b85c") # 若苗
const AOTA := Color("#6f8f45") # 青田
const SUGIMORI := Color("#3f5a3a") # 杉森
const KAWA := Color("#6f9a9c") # 川
const UMI := Color("#3f6f86") # 海
const OKI := Color("#2f566b") # 沖
const KAWARA := Color("#6f747a") # 瓦
const SHIKKUI := Color("#ece4d2") # 漆喰
const SABISHU := Color("#b0533a") # 錆朱
const ASAGI := Color("#5e8f95") # 浅葱屋根
const NAMARI := Color("#6e6f6a") # 鉛（道）
const WHITE_LINE := Color("#e8e6de") # 白線
const SLATE := Color("#9a968c") # スレート
const BENI := Color("#b8402e") # 紅
const SMOKE := Color("#c9c6bd") # 煙
const SUMI := Color("#26231f") # 墨
const SORA := Color("#c8d6dc") # 空
const KAMI := Color("#ebe4d4") # 紙（町役場の書類）
const SHU := Color("#c0392b") # 朱（stamp only）
const ZONE_RES := Color("#9cc16a") # 住居系
const ZONE_COM := Color("#e39a9a") # 商業系
const ZONE_IND := Color("#8fb4d6") # 工業系
const POWER_ON := Color("#e3c35a")
const POWER_OFF := Color("#4a5a6a")
const SCAFFOLD := Color("#777b76")
const GLASS_DARK := Color("#4a5a6a")
const GARASU := Color("#56666d") # 窓ガラス
const IBUSHI := Color("#4c5055") # 燻し瓦
const SUNA := Color("#d8c9a0") # 砂浜
const AZE := Color("#9fa36b") # 畦
const HATAKE := Color("#8f7d55") # 畑の土
const KONKURI := Color("#b9b4a8") # コンクリート
const KINARI := Color("#e3d6bd") # 生成り
const HAIJIRO := Color("#d2d0c9") # 灰白
const SUNAIRO := Color("#cbb79b") # 砂色タイル
const SAKURANEZU := Color("#dccbc3") # 桜鼠
const ROKUSHO := Color("#486a5c") # 緑青
const OITAKE := Color("#6a8372") # 老竹色
const TANBO := Color("#6a8548") # 青田（田の主調）
const SANAE := Color("#8a9c5c") # 早苗
const MUGI := Color("#b5a774") # 麦秋
const KARITA := Color("#a99a6c") # 刈田
const ASASE := Color("#7aa29e") # 浅瀬
const SARACHI := Color("#b8ad92") # 造成地
const JARI := Color("#a7a28c") # 宅地の砂利と庭
const KOJO := Color("#8f8f88") # 工場の構内
const INK2 := Color("#5d574d") # 薄い墨（ラベル）

## wall colours picked per building, flat-roof colours picked per building
const KABE: Array[Color] = [Color("#ece4d2"), Color("#e3d6bd"), Color("#d2d0c9"), Color("#cbb79b"), Color("#dccbc3")]
const OKUJO: Array[Color] = [Color("#9a968c"), Color("#b9b4a8"), Color("#6a8372"), Color("#d2d0c9")]
const RAMPS := {
	"pollution": [Color("#ece4d2"), Color("#c9c6bd"), Color("#9a968c"), Color("#6d675f"), Color("#4a3f35")],
	"landvalue": [Color("#f1ecdf"), Color("#e8d9a8"), Color("#d4b56a"), Color("#b8873a"), Color("#8a5a22")],
	"traffic": [Color("#f1ecdf"), Color("#e9c9a0"), Color("#d89a5e"), Color("#b8613a"), Color("#7f2f20")],
	"crime": [Color("#f1ecdf"), Color("#c9cbd6"), Color("#9aa0b8"), Color("#6a7194"), Color("#3c4268")],
}
const ROOF_TINTS: Array[Color] = [Color("#6f747a"), Color("#4c5055"), Color("#b0533a"), Color("#5e8f95"), Color("#6f747a")]
const SIGN_TINTS: Array[Color] = [Color("#b8402e"), Color("#5e8f95"), Color("#b0533a"), Color("#486a5c"), Color("#b8402e")]
const IND_TINTS: Array[Color] = [Color("#5e8f95"), Color("#6f747a"), Color("#9a968c"), Color("#5e8f95")]


static func lin(c: Color) -> Color:
	return c.srgb_to_linear()


## THREE.Color(a).lerp(b, t): the mix happens in linear light; returns the sRGB colour.
static func mix(a: Color, b: Color, t: float) -> Color:
	return a.srgb_to_linear().lerp(b.srgb_to_linear(), t).linear_to_srgb()


static func zone_color(t: int) -> Color:
	if t == MachiSim.T_RES:
		return ZONE_RES
	if t == MachiSim.T_COM:
		return ZONE_COM
	return ZONE_IND


## Every colour in the table, for the palette-coverage check of the harness.
static func all_colors() -> Array[Color]:
	var out: Array[Color] = [WAKANAE, AOTA, SUGIMORI, KAWA, UMI, OKI, KAWARA, SHIKKUI, SABISHU, ASAGI, NAMARI, WHITE_LINE, SLATE, BENI,
		SMOKE, SUMI, SORA, KAMI, SHU, ZONE_RES, ZONE_COM, ZONE_IND, POWER_ON, POWER_OFF, SCAFFOLD, GLASS_DARK, GARASU, IBUSHI, SUNA, AZE,
		HATAKE, KONKURI, KINARI, HAIJIRO, SUNAIRO, SAKURANEZU, ROKUSHO, OITAKE, TANBO, SANAE, MUGI, KARITA, ASASE, SARACHI, JARI, KOJO]
	for k in RAMPS:
		for c in RAMPS[k]:
			if not out.has(c):
				out.append(c)
	return out
