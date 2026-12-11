class_name MachiSim
extends RefCounted
## Deterministic city simulation for 「町から市へ」: a line-by-line GDScript port of game-core.js (three.js build).
## Rules and balance are unchanged. Every float expression keeps the JS evaluation order, the float32 maps are
## PackedFloat32Array (stores round like Float32Array), Math.hypot / Math.round follow V8, and sorts are stable,
## so the port matches the JS bit for bit (tools/verify_port.gd against tools/golden/port-golden.json).

const W := 24
const H := 24
const N := 576
const B_LAND := 0
const B_FOREST := 1
const B_RIVER := 2
const B_SEA := 3
const T_NONE := 0
const T_ROAD := 1
const T_RES := 2
const T_COM := 3
const T_IND := 4
const T_COAL := 5
const T_HYDRO := 6
const T_PARK := 7
const T_POLICE := 8

const TOOL_KEYS: Array[String] = ["road", "res", "com", "ind", "coal", "hydro", "park", "police", "doze"]
const TOOLS := {
	"road": {"t": T_ROAD, "cost": 10, "label": "道路", "sz": 1},
	"res": {"t": T_RES, "cost": 50, "label": "住宅地", "sz": 1},
	"com": {"t": T_COM, "cost": 50, "label": "商業地", "sz": 1},
	"ind": {"t": T_IND, "cost": 50, "label": "工業地", "sz": 1},
	"coal": {"t": T_COAL, "cost": 3000, "label": "火力発電所", "sz": 2},
	"hydro": {"t": T_HYDRO, "cost": 2500, "label": "水力発電所", "sz": 1},
	"park": {"t": T_PARK, "cost": 20, "label": "公園", "sz": 1},
	"police": {"t": T_POLICE, "cost": 500, "label": "警察署", "sz": 1},
	"doze": {"t": T_NONE, "cost": 5, "label": "撤去", "sz": 1},
}

# 【パラメーター】 the single tuning table (same values as P in game-core.js).
const MONTHS := 144
const START_FUNDS := 15000
const START_TAX := 7
const GOAL_POP := 50000
const BRIDGE_COST := 50
const FOREST_COST := 10
const RES_POP: Array[int] = [0, 100, 270, 520, 860]
const COM_JOBS: Array[int] = [0, 60, 160, 300, 480]
const IND_JOBS: Array[int] = [0, 70, 180, 320, 500]
const COAL_CAP := 60
const HYDRO_CAP := 25
const ACCESS_DIST := 2
const MAX_TRIP := 22
const ROAD_CAP := 320
const IND_POL: Array[int] = [0, 30, 45, 60, 75]
const COAL_POL := 110
const TRAF_HEAVY_POL := 50
const TRAF_LIGHT_POL := 22
const LIGHT_LOAD := 90
const WIND_SHARE := 0.55
const POL_PASSES := 3
const POL_KEEP := 0.72
const ABSORB := 0.7
const LV_CENTRE := 150
const LV_PER_TILE := 4.5
const LV_WATER := 28
const LV_GREEN := 18
const LV_PARK := 22
const LV_POL_K := 1.2
const POLICE_R := 6
const POLICE_POW := 150
const P_UP_BASE := 0.04
const P_DOWN_BASE := 0.04
const P_SCALE := 20000
const ROAD_UPKEEP := 0.6
const COAL_UPKEEP := 40
const HYDRO_UPKEEP := 15
const POLICE_UPKEEP := 15
const PARK_UPKEEP := 0.5
const TAX_K := 0.26
const VALVE_R := 2000
const VALVE_CI := 1500
const EXT_MARKET := 1.1
const MIN_IND := 300

## Pacific-side Japan: month 1..12 -> [dx, dy, name, strength]; +y is south (towards the sea).
const WIND := {
	1: [1, 1, "北西", 1.0], 2: [1, 1, "北西", 1.0], 3: [1, 1, "北西", 0.8], 4: [1, 0, "西", 0.6], 5: [-1, -1, "南東", 0.4],
	6: [-1, -1, "南東", 0.45], 7: [-1, -1, "南東", 0.5], 8: [-1, -1, "南東", 0.45], 9: [0, 1, "北", 0.6], 10: [1, 1, "北西", 0.8],
	11: [1, 1, "北西", 1.0], 12: [1, 1, "北西", 1.0],
}
const NB4: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
const PROBLEM_KEYS: Array[String] = ["pollution", "crime", "traffic", "tax", "jobs", "power", "housing"]

## xorshift32 with the same state and output as rng() in game-core.js.
class Rng:
	extends RefCounted
	var state: int = 1

	func _init(seed_value: int) -> void:
		state = seed_value & 0xFFFFFFFF
		if state == 0:
			state = 1

	func next() -> float:
		var s := state
		s ^= (s << 13) & 0xFFFFFFFF
		s ^= s >> 17
		s ^= (s << 5) & 0xFFFFFFFF
		state = s
		return float(s) / 4294967296.0


# ---- state -------------------------------------------------------------------------------------------------
var seed: int = 1
var base := PackedByteArray()
var t := PackedByteArray()
var lvl := PackedByteArray()
var anchor := PackedInt32Array()
var month: int = 0
var funds: int = START_FUNDS
var tax: int = START_TAX
var valve_r: float = 0.0
var valve_c: float = 0.0
var valve_i: float = 0.0
var pop: int = 0
var jobs_c: int = 0
var jobs_i: int = 0
var pop_hist := PackedInt64Array()
var funds_hist := PackedInt64Array()
var pol := PackedFloat32Array()
var lv := PackedFloat32Array()
var crime := PackedFloat32Array()
var traffic := PackedFloat32Array()
var powered := PackedByteArray()
var access := PackedByteArray()
var trip := PackedInt32Array()
var police := PackedFloat32Array()
var power_cap: int = 0
var power_need: int = 0
var edge_road: int = 0
var centre_x: float = 12.0
var centre_y: float = 12.0
var year_income: int = 0
var year_upkeep: int = 0
var year_build: int = 0
var last_year: Dictionary = {}
var problems: Array = []
var approval: int = 60
var over: bool = false
var city_month: int = -1
var events: Array = []
var placed: int = 0
var rand: Rng
var no_wind: bool = false
var end_reason: String = ""


# ---- JS number helpers -------------------------------------------------------------------------------------
## ToUint32 of a JS number that holds an integer (seed arithmetic is done in doubles, like JS).
static func to_u32(d: float) -> int:
	var m := fmod(d, 4294967296.0)
	if m < 0.0:
		m += 4294967296.0
	return int(m)


## Math.round: the nearest integer, halves toward +infinity.
static func js_round(x: float) -> float:
	var r := floorf(x)
	if x - r >= 0.5:
		r += 1.0
	return r


## Math.hypot as V8 computes it for two arguments (normalise by the max, Kahan sum, sqrt * max).
static func js_hypot(a: float, b: float) -> float:
	var aa := absf(a)
	var ab := absf(b)
	var mx := 0.0
	if aa > mx:
		mx = aa
	if ab > mx:
		mx = ab
	if mx == 0.0:
		return 0.0
	var sum := 0.0
	var comp := 0.0
	var n := aa / mx
	var summand := n * n - comp
	var pre := sum + summand
	comp = (pre - sum) - summand
	sum = pre
	n = ab / mx
	summand = n * n - comp
	pre = sum + summand
	comp = (pre - sum) - summand
	sum = pre
	return sqrt(sum) * mx


static func idx(x: int, y: int) -> int:
	return y * W + x


static func in_b(x: int, y: int) -> bool:
	return x >= 0 and y >= 0 and x < W and y < H


static func is_zone(tt: int) -> bool:
	return tt == T_RES or tt == T_COM or tt == T_IND


static func date_of(m: int) -> Vector2i:
	return Vector2i(1 + floori(float(m + 3) / 12.0), ((m + 3) % 12) + 1)


func wind_of() -> Array:
	return WIND[date_of(month).y]


static func tax_effect(tv: int) -> int:
	if tv <= 7:
		return (7 - tv) * 35
	return -((tv - 7) * (tv - 7)) * 12 - (tv - 7) * 10


static func new_zeros_f32() -> PackedFloat32Array:
	var a := PackedFloat32Array()
	a.resize(N)
	a.fill(0.0)
	return a


static func new_zeros_u8() -> PackedByteArray:
	var a := PackedByteArray()
	a.resize(N)
	a.fill(0)
	return a


static func new_fill_i32(v: int) -> PackedInt32Array:
	var a := PackedInt32Array()
	a.resize(N)
	a.fill(v)
	return a


# ---- map: a river town between wooded hills (north-west) and the sea (south) -------------------------------
static func new_game(seed_in: int, no_wind_opt: bool = false) -> MachiSim:
	var g := MachiSim.new()
	var sd := seed_in & 0xFFFFFFFF
	if sd == 0:
		sd = 1
	var r := Rng.new(to_u32(float(sd) * 2654435761.0 + 11.0))
	var b := new_zeros_u8()
	var sea_row := H - 3
	var rx := 9 + floori(r.next() * 5.0)
	for y in H:
		if y > 2 and r.next() < 0.45:
			rx += -1 if r.next() < 0.5 else 1
		rx = maxi(6, mini(W - 7, rx))
		for x in W:
			var coast := sea_row + int(js_round(sin(float(x) * 0.45 + float(sd)) * 0.8))
			if y >= coast:
				b[idx(x, y)] = B_SEA
			elif x == rx or (y >= coast - 2 and x == rx + 1):
				b[idx(x, y)] = B_RIVER
			elif float(x) + float(y) * 1.3 < 9.0 + r.next() * 3.0 or (y < 3 and x > W - 6 and r.next() < 0.6):
				b[idx(x, y)] = B_FOREST
	var tt := new_zeros_u8()
	# A prefectural road (県道) enters from the west edge and ends at the river: the neighbour-town link.
	var ry := 10 + floori(r.next() * 3.0)
	for x in W:
		var i := idx(x, ry)
		if b[i] == B_RIVER:
			break
		if b[i] != B_SEA:
			tt[i] = T_ROAD
			if b[i] == B_FOREST:
				b[i] = B_LAND
	g.seed = sd
	g.base = b
	g.t = tt
	g.lvl = new_zeros_u8()
	g.anchor = new_fill_i32(-1)
	g.pol = new_zeros_f32()
	g.lv = new_zeros_f32()
	g.crime = new_zeros_f32()
	g.traffic = new_zeros_f32()
	g.powered = new_zeros_u8()
	g.access = new_zeros_u8()
	g.trip = new_fill_i32(0)
	g.police = new_zeros_f32()
	g.edge_road = idx(0, ry)
	g.rand = r
	g.no_wind = no_wind_opt
	g.derive()
	return g


# ---- building ----------------------------------------------------------------------------------------------
func cost_of(tool: String, x: int, y: int) -> float:
	if not TOOLS.has(tool):
		return INF
	if not in_b(x, y):
		return INF
	var d: Dictionary = TOOLS[tool]
	var i := idx(x, y)
	var b := base[i]
	if tool == "doze":
		if t[i] != 0:
			return float(d["cost"])
		return float(FOREST_COST) if b == B_FOREST else INF
	if d["sz"] == 2:
		var c: int = d["cost"]
		for yy in range(y, y + 2):
			for xx in range(x, x + 2):
				if not in_b(xx, yy):
					return INF
				var j := idx(xx, yy)
				if t[j] != 0 or base[j] == B_RIVER or base[j] == B_SEA:
					return INF
				if base[j] == B_FOREST:
					c += FOREST_COST
		return float(c)
	if t[i] != 0:
		return INF
	if b == B_SEA:
		return INF
	if tool == "hydro":
		return float(d["cost"]) if b == B_RIVER else INF
	if b == B_RIVER:
		return float(BRIDGE_COST) if tool == "road" else INF
	return float(int(d["cost"]) + (FOREST_COST if b == B_FOREST else 0))


func legal_tax(v: int) -> bool:
	return not over and v >= 0 and v <= 20


func legal_build(tool: String, x: int, y: int) -> bool:
	if over:
		return false
	var c := cost_of(tool, x, y)
	return not is_inf(c) and c <= float(funds)


func set_tax(v: int) -> bool:
	if not legal_tax(v):
		return false
	tax = v
	return true


func build(tool: String, x: int, y: int) -> bool:
	if not legal_build(tool, x, y):
		return false
	var c := int(cost_of(tool, x, y))
	var d: Dictionary = TOOLS[tool]
	var i := idx(x, y)
	funds -= c
	year_build += c
	placed += 1
	if tool == "doze":
		if t[i] == T_COAL:
			var k := anchor[i]
			for j in N:
				if anchor[j] == k:
					t[j] = 0
					anchor[j] = -1
					lvl[j] = 0
		else:
			t[i] = T_NONE
			lvl[i] = 0
		if base[i] == B_FOREST:
			base[i] = B_LAND
	elif d["sz"] == 2:
		for yy in range(y, y + 2):
			for xx in range(x, x + 2):
				var j := idx(xx, yy)
				t[j] = d["t"]
				anchor[j] = i
				if base[j] == B_FOREST:
					base[j] = B_LAND
	else:
		t[i] = d["t"]
		lvl[i] = 0
		if base[i] == B_FOREST:
			base[i] = B_LAND
	events.append({"k": "build", "tool": tool, "x": x, "y": y})
	derive_power()
	return true


## Paint a line or rectangle of one tool; returns tiles built. Roads/zones only.
func paint(tool: String, x0: int, y0: int, x1: int, y1: int) -> int:
	var n := 0
	for y in range(mini(y0, y1), maxi(y0, y1) + 1):
		for x in range(mini(x0, x1), maxi(x0, x1) + 1):
			if build(tool, x, y):
				n += 1
	return n


func paint_cost(tool: String, x0: int, y0: int, x1: int, y1: int) -> Vector2:
	var c := 0.0
	var n := 0
	for y in range(mini(y0, y1), maxi(y0, y1) + 1):
		for x in range(mini(x0, x1), maxi(x0, x1) + 1):
			var k := cost_of(tool, x, y)
			if not is_inf(k):
				c += k
				n += 1
	return Vector2(c, n)


# ---- derived maps ------------------------------------------------------------------------------------------
func derive_power() -> void:
	var seen := new_fill_i32(-1)
	powered.fill(0)
	var cap := 0
	var need := 0
	for s in N:
		if seen[s] >= 0 or t[s] == T_NONE:
			continue
		var comp := PackedInt32Array([s])
		seen[s] = s
		var c := 0
		var h := 0
		while h < comp.size():
			var i := comp[h]
			var x := i % W
			@warning_ignore("integer_division")
			var y := i / W
			if t[i] == T_COAL and anchor[i] == i:
				c += COAL_CAP
			if t[i] == T_HYDRO:
				c += HYDRO_CAP
			for d in NB4:
				var nx := x + d.x
				var ny := y + d.y
				if not in_b(nx, ny):
					continue
				var j := idx(nx, ny)
				if seen[j] < 0 and t[j] != T_NONE:
					seen[j] = s
					comp.append(j)
			h += 1
		# BFS order == distance order from the start tile; power the nearest zones first.
		var left := c
		cap += c
		for i in comp:
			if is_zone(t[i]):
				need += 1
				if left > 0:
					powered[i] = 1
					left -= 1
			elif c > 0:
				powered[i] = 1
	power_cap = cap
	power_need = need


static func blur(src: PackedFloat32Array, passes: int) -> PackedFloat32Array:
	# neighbours in NB4 order (+x, -x, +y, -y), each added only when on the board, like blur() in game-core.js
	var a := src
	for p in passes:
		var b := PackedFloat32Array()
		b.resize(N)
		var i := 0
		for y in H:
			for x in W:
				var s := a[i] * 4.0
				var w := 4
				if x + 1 < W:
					s += a[i + 1]
					w += 1
				if x > 0:
					s += a[i - 1]
					w += 1
				if y + 1 < H:
					s += a[i + W]
					w += 1
				if y > 0:
					s += a[i - W]
					w += 1
				b[i] = s / float(w)
				i += 1
		a = b
	return a


func pop_of(i: int) -> int:
	var tt := t[i]
	var l := lvl[i]
	if tt == T_RES:
		return RES_POP[l]
	if tt == T_COM:
		return COM_JOBS[l]
	if tt == T_IND:
		return IND_JOBS[l]
	return 0


## Multi-source BFS on road tiles from road tiles that serve the wanted zones (plus the edge road = 隣町).
func road_dist(want_res: bool) -> PackedInt32Array:
	var d := new_fill_i32(-1)
	var q := PackedInt32Array()
	# zone tiles that are built (lvl > 0) and of the wanted kind
	var wanted := new_zeros_u8()
	for j in N:
		var tj := t[j]
		if lvl[j] > 0 and ((tj == T_RES) if want_res else (tj == T_COM or tj == T_IND)):
			wanted[j] = 1
	for i in N:
		if t[i] != T_ROAD:
			continue
		var ok := i == edge_road
		if not ok:
			var x := i % W
			@warning_ignore("integer_division")
			var y := i / W
			for yy in range(maxi(0, y - ACCESS_DIST), mini(H - 1, y + ACCESS_DIST) + 1):
				var ry := ACCESS_DIST - absi(yy - y)
				for xx in range(maxi(0, x - ry), mini(W - 1, x + ry) + 1):
					if wanted[yy * W + xx] != 0:
						ok = true
						break
				if ok:
					break
		if ok:
			d[i] = 0
			q.append(i)
	var h := 0
	while h < q.size():
		var i := q[h]
		var x := i % W
		var di := d[i] + 1
		if x + 1 < W and t[i + 1] == T_ROAD and d[i + 1] < 0:
			d[i + 1] = di
			q.append(i + 1)
		if x > 0 and t[i - 1] == T_ROAD and d[i - 1] < 0:
			d[i - 1] = di
			q.append(i - 1)
		if i + W < N and t[i + W] == T_ROAD and d[i + W] < 0:
			d[i + W] = di
			q.append(i + W)
		if i - W >= 0 and t[i - W] == T_ROAD and d[i - W] < 0:
			d[i - W] = di
			q.append(i - W)
		h += 1
	return d


func nearest_road(i: int) -> int:
	# the first road at the smallest Manhattan distance <= 2, scanning rows then columns (same pick as the JS)
	var x := i % W
	@warning_ignore("integer_division")
	var y := i / W
	var best := -1
	var bd := 99
	for yy in range(maxi(0, y - ACCESS_DIST), mini(H - 1, y + ACCESS_DIST) + 1):
		var dy := absi(yy - y)
		for xx in range(maxi(0, x - ACCESS_DIST), mini(W - 1, x + ACCESS_DIST) + 1):
			var m := absi(xx - x) + dy
			if m > ACCESS_DIST or m >= bd:
				continue
			if t[yy * W + xx] == T_ROAD:
				best = yy * W + xx
				bd = m
	return best


func compute_traffic() -> void:
	var d_res := road_dist(true)
	var d_job := road_dist(false)
	var load := new_zeros_f32()
	access.fill(0)
	trip.fill(-1)
	for i in N:
		if not is_zone(t[i]):
			continue
		var r0 := nearest_road(i)
		if r0 < 0:
			continue
		access[i] = 1
		var dm := d_job if t[i] == T_RES else d_res
		if dm[r0] < 0 or dm[r0] > MAX_TRIP:
			trip[i] = -1
			continue
		trip[i] = dm[r0]
		var trips := float(pop_of(i)) / 10.0
		if trips == 0.0:
			continue
		var c := r0
		var guard := 0
		# walk down the distance gradient, adding load (like Micropolis' trip stack)
		while dm[c] > 0:
			if guard >= 64:
				break
			guard += 1
			load[c] += trips
			var x := c % W
			var dc := dm[c]
			var nx := -1
			if x + 1 < W and dm[c + 1] >= 0 and dm[c + 1] < dc:
				nx = c + 1
			elif x > 0 and dm[c - 1] >= 0 and dm[c - 1] < dc:
				nx = c - 1
			elif c + W < N and dm[c + W] >= 0 and dm[c + W] < dc:
				nx = c + W
			elif c - W >= 0 and dm[c - W] >= 0 and dm[c - W] < dc:
				nx = c - W
			if nx < 0:
				break
			c = nx
		load[c] += trips
	for i in N:
		traffic[i] = traffic[i] * 0.4 + load[i] * 0.6 if t[i] == T_ROAD else 0.0


func compute_pollution() -> void:
	var src := new_zeros_f32()
	for i in N:
		var tt := t[i]
		if tt == T_IND:
			src[i] = IND_POL[lvl[i]]
		elif tt == T_COAL:
			src[i] = COAL_POL
		elif tt == T_ROAD:
			src[i] = TRAF_HEAVY_POL if traffic[i] > ROAD_CAP else (TRAF_LIGHT_POL if traffic[i] > LIGHT_LOAD else 0)
	var wd := wind_of()
	var wx: int = wd[0]
	var wy: int = wd[1]
	var ws: float = wd[3]
	var a := 0.0 if no_wind else WIND_SHARE * ws
	var cur := new_zeros_f32()
	for i in N:
		cur[i] = pol[i] * POL_KEEP + src[i]
	for pass_i in POL_PASSES:
		var adv := new_zeros_f32()
		var ai := 0
		for y in H:
			var ny := y + wy
			for x in W:
				var v := cur[ai]
				var nx := x + wx
				if nx >= 0 and ny >= 0 and nx < W and ny < H:
					adv[ny * W + nx] += v * a
					adv[ai] += v * (1.0 - a)
				else:
					adv[ai] += v * (1.0 - a)
				ai += 1
		cur = blur(adv, 1)
		for i in N:
			var b := base[i]
			if b == B_FOREST or t[i] == T_PARK or b == B_SEA:
				cur[i] *= ABSORB
	for i in N:
		pol[i] = minf(255.0, cur[i])


func compute_centre() -> void:
	var sx := 0
	var sy := 0
	var s := 0
	for i in N:
		var p := pop_of(i) + 1 if is_zone(t[i]) else 0
		if p != 0:
			sx += (i % W) * p
			@warning_ignore("integer_division")
			sy += (i / W) * p
			s += p
	if s != 0:
		centre_x = float(sx) / float(s)
		centre_y = float(sy) / float(s)
	else:
		centre_x = float(W) / 2.0
		centre_y = float(H) / 2.0


## 1 where a tile within the square of radius 2 (clipped to the board) passes the mask.
static func near2(mask: PackedByteArray) -> PackedByteArray:
	var hx := new_zeros_u8()
	var i := 0
	for y in H:
		for x in W:
			if (mask[i] != 0 or (x > 0 and mask[i - 1] != 0) or (x > 1 and mask[i - 2] != 0)
					or (x + 1 < W and mask[i + 1] != 0) or (x + 2 < W and mask[i + 2] != 0)):
				hx[i] = 1
			i += 1
	var out := new_zeros_u8()
	for j in N:
		if (hx[j] != 0 or (j >= W and hx[j - W] != 0) or (j >= 2 * W and hx[j - 2 * W] != 0)
				or (j + W < N and hx[j + W] != 0) or (j + 2 * W < N and hx[j + 2 * W] != 0)):
			out[j] = 1
	return out


func compute_land_value() -> void:
	var m_water := new_zeros_u8()
	var m_green := new_zeros_u8()
	var m_park := new_zeros_u8()
	for i in N:
		var b := base[i]
		if b == B_RIVER or b == B_SEA:
			m_water[i] = 1
		if b == B_FOREST:
			m_green[i] = 1
		if t[i] == T_PARK:
			m_park[i] = 1
	var n_water := near2(m_water)
	var n_green := near2(m_green)
	var n_park := near2(m_park)
	for y in H:
		for x in W:
			var i := y * W + x
			if base[i] == B_SEA or base[i] == B_RIVER:
				lv[i] = 0.0
				continue
			var v := float(LV_CENTRE) - js_hypot(float(x) - centre_x, float(y) - centre_y) * LV_PER_TILE
			if n_water[i] != 0:
				v += LV_WATER
			if n_green[i] != 0:
				v += LV_GREEN
			if n_park[i] != 0:
				v += LV_PARK
			v -= pol[i] * LV_POL_K
			if crime[i] > 190.0:
				v -= 20.0
			lv[i] = maxf(1.0, minf(250.0, v))


func compute_crime() -> void:
	var st := new_zeros_f32()
	var dens := new_zeros_f32()
	for i in N:
		if t[i] == T_POLICE and powered[i] != 0:
			st[i] = POLICE_POW * 4
		dens[i] = float(pop_of(i)) / 12.0
	police = blur(st, POLICE_R)
	var tmp := blur(dens, 2)
	for i in N:
		if lv[i] == 0.0:
			crime[i] = 0.0
			continue
		var has_people := tmp[i] > 1.0
		crime[i] = maxf(0.0, minf(250.0, 128.0 - lv[i] + tmp[i] - police[i])) if has_people else 0.0


func valves() -> void:
	var res := 0
	var com := 0
	var ind := 0
	for i in N:
		var tt := t[i]
		if tt == T_RES:
			res += pop_of(i)
		elif tt == T_COM:
			com += pop_of(i)
		elif tt == T_IND:
			ind += pop_of(i)
	pop = res
	jobs_c = com
	jobs_i = ind
	var workers := float(res) * 0.5
	var jobs := com + ind
	var employment := float(jobs) / workers if workers > 0.0 else 1.0
	var proj_w := workers * employment + workers * 0.02
	var labor := maxf(0.0, minf(1.3, workers / float(jobs))) if jobs > 0 else 1.0
	var proj_c := ((workers + float(jobs)) / 3.7) * labor
	var proj_i := maxf(float(ind) * labor * EXT_MARKET, float(MIN_IND))
	var rr := minf(2.0, proj_w / workers if workers > 0.0 else 1.3)
	var cr := minf(2.0, proj_c / float(com) if com > 0 else maxf(1.3, proj_c / 100.0))
	var ir := minf(2.0, proj_i / float(ind) if ind > 0 else 1.6) # Micropolis overwrote resRatio with indRatio here (a bug); kept separate
	var te := float(tax_effect(tax))
	valve_r = clampf(valve_r + (rr - 1.0) * 600.0 + te, -VALVE_R, VALVE_R)
	valve_c = clampf(valve_c + (cr - 1.0) * 600.0 + te, -VALVE_CI, VALVE_CI)
	valve_i = clampf(valve_i + (ir - 1.0) * 600.0 + te, -VALVE_CI, VALVE_CI)


## land value classes (low/mid/upper/high) cap the building height
static func lv_cap(v: float) -> int:
	if v < 30.0:
		return 1
	if v < 70.0:
		return 2
	if v < 120.0:
		return 3
	return 4


func local_eval(i: int) -> float:
	var tt := t[i]
	if access[i] == 0:
		return -3000.0
	if lvl[i] > 0 and trip[i] < 0:
		return -3000.0
	if tt == T_RES:
		var v := lv[i] - pol[i]
		var s := -3000.0 if v < 0.0 else minf(v * 32.0, 6000.0) - 3000.0
		if crime[i] > 120.0:
			s -= (crime[i] - 120.0) * 15.0
		if trip[i] > 12:
			s -= float(trip[i] - 12) * 120.0
		return s
	if tt == T_COM:
		var s := (lv[i] - 70.0) * 25.0
		if crime[i] > 120.0:
			s -= (crime[i] - 120.0) * 15.0
		return s
	return 0.0 # industry: demand and traffic only


func grow() -> void:
	for i in N:
		var tt := t[i]
		if not is_zone(tt):
			continue
		var v := valve_r if tt == T_RES else (valve_c if tt == T_COM else valve_i)
		var s := v + local_eval(i)
		if powered[i] == 0:
			s = -1500.0
		var pu := maxf(0.0, minf(0.35, P_UP_BASE + s / float(P_SCALE)))
		var pd := maxf(0.0, minf(0.35, P_DOWN_BASE - s / float(P_SCALE)))
		var cap := 4 if tt == T_IND else lv_cap(lv[i])
		var u := rand.next()
		if s > -350.0 and u < pu and lvl[i] < cap:
			lvl[i] += 1
			if lvl[i] >= 3:
				@warning_ignore("integer_division")
				events.append({"k": "up", "x": i % W, "y": i / W, "l": lvl[i]})
		elif s < 350.0 and u > 1.0 - pd and lvl[i] > 0:
			lvl[i] -= 1
		elif lvl[i] > cap:
			lvl[i] -= 1


func budget() -> void:
	var inc := 0.0
	var up := 0.0
	for i in N:
		var tt := t[i]
		if is_zone(tt):
			inc += float(pop_of(i)) * (lv[i] / 120.0) * (float(tax) / 100.0) * TAX_K
		if tt == T_ROAD:
			up += ROAD_UPKEEP * (3.0 if base[i] == B_RIVER else 1.0)
		elif tt == T_COAL and anchor[i] == i:
			up += COAL_UPKEEP
		elif tt == T_HYDRO:
			up += HYDRO_UPKEEP
		elif tt == T_POLICE:
			up += POLICE_UPKEEP
		elif tt == T_PARK:
			up += PARK_UPKEEP
	var inc_i := int(js_round(inc))
	var up_i := int(js_round(up))
	funds += inc_i - up_i
	year_income += inc_i
	year_upkeep += up_i


## Problems, as in the city evaluation's "what do the citizens think" list.
func evaluate() -> void:
	var pc := 0
	var w_pol := 0.0
	var w_cr := 0.0
	var w_lv := 0.0
	var n_tr := 0
	var n_jam := 0
	for i in N:
		if t[i] == T_RES and lvl[i] != 0:
			var p := pop_of(i)
			pc += p
			w_pol += float(p) * pol[i]
			w_cr += float(p) * crime[i]
			w_lv += float(p) * lv[i]
		if t[i] == T_ROAD:
			n_tr += 1
			if traffic[i] > ROAD_CAP:
				n_jam += 1
	var workers := float(pop) * 0.5
	var jobs := jobs_c + jobs_i
	var pr: Array[float] = [
		minf(100.0, (w_pol / float(pc)) / 1.2) if pc != 0 else 0.0,
		minf(100.0, (w_cr / float(pc)) / 1.6) if pc != 0 else 0.0,
		minf(100.0, (float(n_jam) / float(n_tr)) * 200.0) if n_tr != 0 else 0.0,
		float(maxi(0, (tax - 7) * 9)),
		maxf(0.0, minf(100.0, (1.0 - float(jobs) / workers) * 160.0)) if workers > 200.0 else 0.0,
		maxf(0.0, minf(100.0, (1.0 - float(power_cap) / float(power_need)) * 150.0)) if power_need != 0 else 0.0,
		maxf(0.0, minf(100.0, (w_lv / float(pc) - 150.0) * 1.2)) if pc != 0 else 0.0,
	]
	# stable sort, highest first (Array.prototype.sort is stable)
	var order: Array[int] = [0, 1, 2, 3, 4, 5, 6]
	for a in range(1, 7):
		var k := order[a]
		var b := a - 1
		while b >= 0 and pr[order[b]] < pr[k]:
			order[b + 1] = order[b]
			b -= 1
		order[b + 1] = k
	problems = []
	for k in order:
		if pr[k] >= 15.0:
			problems.append([PROBLEM_KEYS[k], int(js_round(pr[k]))])
	var worst := 0.0
	for v in pr:
		worst += v
	var target := maxf(5.0, minf(95.0, 88.0 - worst * 0.35))
	approval = int(js_round(float(approval) * 0.7 + target * 0.3))


func derive() -> void:
	derive_power()
	compute_traffic()
	compute_pollution()
	compute_centre()
	compute_land_value()
	compute_crime()
	evaluate()


## One month.
func step() -> void:
	if over:
		return
	events = []
	derive_power()
	compute_traffic()
	compute_pollution()
	compute_centre()
	compute_land_value()
	compute_crime()
	valves()
	grow()
	budget()
	evaluate()
	month += 1
	pop_hist.append(pop)
	funds_hist.append(funds)
	if pop >= GOAL_POP and city_month < 0:
		city_month = month
		events.append({"k": "city"})
	if date_of(month).y == 4: # fiscal year closed at the end of March (決算)
		last_year = {"income": year_income, "upkeep": year_upkeep, "build": year_build, "net": year_income - year_upkeep, "funds": funds, "pop": pop}
		year_income = 0
		year_upkeep = 0
		year_build = 0
		events.append({"k": "kessan"})
		if funds < 0:
			over = true
			end_reason = "bankrupt"
	if month >= MONTHS:
		over = true
		if end_reason == "":
			end_reason = "term"


## Result: 市制施行 needs 50,000 people (地方自治法 第8条).
func result_of() -> Dictionary:
	var ok := city_month >= 0
	var rank := "不可"
	if end_reason == "bankrupt":
		rank = "不可"
	elif ok and city_month <= 108 and approval >= 50:
		rank = "優"
	elif ok:
		rank = "良"
	elif float(pop) >= float(GOAL_POP) * 0.6:
		rank = "可"
	return {"rank": rank, "pop": pop, "city": ok, "city_year": date_of(city_month - 1).x if ok else 0, "approval": approval, "funds": funds, "end": end_reason}


func observe() -> Dictionary:
	var d := date_of(month)
	var w := wind_of()
	return {"month": month, "year": d.x, "mon": d.y, "pop": pop, "funds": funds, "tax": tax,
		"valve": {"r": valve_r, "c": valve_c, "i": valve_i}, "wind": w[2], "power": {"cap": power_cap, "need": power_need},
		"approval": approval, "problems": problems.slice(0, 3), "city": city_month, "over": over, "end": end_reason}


## Enumerate the currently legal build/tax actions (same order as legalActions in game-core.js).
func legal_actions() -> Array:
	var out := []
	for v in range(0, 21):
		if legal_tax(v):
			out.append({"type": "tax", "v": v})
	for tool in TOOL_KEYS:
		for y in H:
			for x in W:
				if legal_build(tool, x, y):
					out.append({"type": "build", "tool": tool, "x": x, "y": y})
	return out


## The 8-hex-digit FNV hash of game-core.js hash().
func hash_js() -> String:
	var a := 2166136261
	var vals := PackedInt64Array([month, funds, tax, rand.state, rand.state >> 16])
	for i in N:
		vals.append(t[i] | (lvl[i] << 4))
		vals.append(int(pol[i]))
	for v in vals:
		a ^= v & 0xff
		a = (a * 16777619) & 0xFFFFFFFF
		a ^= (v >> 8) & 0xff
		a = (a * 16777619) & 0xFFFFFFFF
	return "%08x" % a


func save_state() -> Dictionary:
	return {"seed": seed, "base": base.duplicate(), "t": t.duplicate(), "lvl": lvl.duplicate(), "anchor": anchor.duplicate(), "month": month,
		"funds": funds, "tax": tax, "valve": [valve_r, valve_c, valve_i], "pop": pop, "jobs": [jobs_c, jobs_i],
		"pol": pol.duplicate(), "lv": lv.duplicate(), "crime": crime.duplicate(), "traffic": traffic.duplicate(), "powered": powered.duplicate(),
		"access": access.duplicate(), "trip": trip.duplicate(), "police": police.duplicate(), "power": [power_cap, power_need],
		"centre": [centre_x, centre_y], "approval": approval, "city_month": city_month,
		"year": [year_income, year_upkeep, year_build], "last_year": last_year.duplicate(), "problems": problems.duplicate(true),
		"pop_hist": pop_hist.duplicate(), "funds_hist": funds_hist.duplicate(), "rs": rand.state, "over": over, "end": end_reason,
		"placed": placed, "no_wind": no_wind}


static func restore_state(o: Dictionary) -> MachiSim:
	var g := new_game(o.seed, o.no_wind)
	g.base = o.base.duplicate()
	g.t = o.t.duplicate()
	g.lvl = o.lvl.duplicate()
	g.anchor = o.anchor.duplicate()
	g.pol = o.pol.duplicate()
	g.lv = o.lv.duplicate()
	g.crime = o.crime.duplicate()
	g.traffic = o.traffic.duplicate()
	g.powered = o.powered.duplicate()
	g.access = o.access.duplicate()
	g.trip = o.trip.duplicate()
	g.police = o.police.duplicate()
	g.month = o.month
	g.funds = o.funds
	g.tax = o.tax
	g.valve_r = o.valve[0]
	g.valve_c = o.valve[1]
	g.valve_i = o.valve[2]
	g.pop = o.pop
	g.jobs_c = o.jobs[0]
	g.jobs_i = o.jobs[1]
	g.power_cap = o.power[0]
	g.power_need = o.power[1]
	g.centre_x = o.centre[0]
	g.centre_y = o.centre[1]
	g.approval = o.approval
	g.city_month = o.city_month
	g.year_income = o.year[0]
	g.year_upkeep = o.year[1]
	g.year_build = o.year[2]
	g.last_year = o.last_year.duplicate()
	g.problems = o.problems.duplicate(true)
	g.pop_hist = o.pop_hist.duplicate()
	g.funds_hist = o.funds_hist.duplicate()
	g.over = o.over
	g.end_reason = o.end
	g.placed = o.placed
	# Do not derive() here: traffic and pollution carry month-to-month memory.
	g.rand.state = o.rs
	return g


## The full state as bytes, laid out like stateBytes() in tools/golden.mjs (for the bit-exact port check).
func state_bytes() -> PackedByteArray:
	var b := PackedByteArray()
	b.resize(4 + 8 + 4 + 4 + 24 + 24 + 8 + 4 + 1 + 16 + 16 + 24)
	var o := 0
	b.encode_s32(o, month); o += 4
	b.encode_double(o, float(funds)); o += 8
	b.encode_s32(o, tax); o += 4
	b.encode_u32(o, rand.state); o += 4
	for v in [valve_r, valve_c, valve_i, float(pop), float(jobs_c), float(jobs_i), float(approval)]:
		b.encode_double(o, v); o += 8
	b.encode_s32(o, city_month); o += 4
	b.encode_u8(o, 1 if over else 0); o += 1
	for v in [float(power_cap), float(power_need), centre_x, centre_y, float(year_income), float(year_upkeep), float(year_build)]:
		b.encode_double(o, v); o += 8
	b.append_array(base)
	b.append_array(t)
	b.append_array(lvl)
	b.append_array(powered)
	b.append_array(access)
	b.append_array(anchor.to_byte_array())
	b.append_array(trip.to_byte_array())
	b.append_array(pol.to_byte_array())
	b.append_array(lv.to_byte_array())
	b.append_array(crime.to_byte_array())
	b.append_array(traffic.to_byte_array())
	b.append_array(police.to_byte_array())
	var tail := PackedByteArray()
	tail.resize(1 + 9 * problems.size())
	tail.encode_u8(0, problems.size())
	var q := 1
	for p in problems:
		tail.encode_u8(q, PROBLEM_KEYS.find(p[0])); q += 1
		tail.encode_double(q, float(p[1])); q += 8
	b.append_array(tail)
	return b
