class_name MachiAgents
extends RefCounted
## Seeded bot policies, ported from agents.mjs (three.js build): the informed planner, the five misconception
## planners, random, idle and mono-tool ablations. Same random draws in the same order as the JS.

const W := MachiSim.W
const H := MachiSim.H
const N := MachiSim.N

const MISCONCEPTIONS := {
	"upwindIndustry": {"windAware": false}, # K1: industry upwind of houses
	"mixedZones": {"separate": false, "parks": false}, # K2: no separation/buffer
	"powerLate": {"powerAhead": false}, # K3: power planning
	"highTax": {"tax": 14}, # K4: tax kills demand
	"onlyHouses": {"balance": false}, # K5: R needs jobs (RCI balance)
}
const PERIM: Array[Vector2i] = [Vector2i(-1, 0), Vector2i(-1, 1), Vector2i(2, 0), Vector2i(2, 1), Vector2i(0, -1), Vector2i(1, -1), Vector2i(0, 2), Vector2i(1, 2)]
const NB4: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]

## Math.hypot for every integer offset on the board, and the offsets ordered by that distance.
static var _hyp := PackedFloat64Array()
static var _by_dist := PackedInt32Array()


static func hyp(dx: int, dy: int) -> float:
	if _hyp.is_empty():
		_build_tables()
	return _hyp[(dx + 23) * 47 + (dy + 23)]


static func _build_tables() -> void:
	_hyp.resize(47 * 47)
	var keys: Array = []
	for dx in range(-23, 24):
		for dy in range(-23, 24):
			var v := MachiSim.js_hypot(float(dx), float(dy))
			_hyp[(dx + 23) * 47 + (dy + 23)] = v
			keys.append([v, (dx + 23) * 47 + (dy + 23)])
	keys.sort_custom(func(a, b): return a[0] < b[0] or (a[0] == b[0] and a[1] < b[1]))
	_by_dist.resize(keys.size())
	for k in keys.size():
		_by_dist[k] = keys[k][1]


static func dist(i: int, x: int, y: int) -> float:
	@warning_ignore("integer_division")
	return hyp((i % W) - x, (i / W) - y)


## Stable sort of [key, ...] rows, highest key first (Array.prototype.sort with (a, b) => b[0] - a[0]).
static func sort_desc(rows: Array) -> Array:
	var out := rows.duplicate()
	for a in range(1, out.size()):
		var k = out[a]
		var b := a - 1
		while b >= 0 and out[b][0] < k[0]:
			out[b + 1] = out[b]
			b -= 1
		out[b + 1] = k
	return out


static func road_near(g: MachiSim, i: int) -> bool:
	var x := i % W
	@warning_ignore("integer_division")
	var y := i / W
	for yy in range(y - 2, y + 3):
		for xx in range(x - 2, x + 3):
			if MachiSim.in_b(xx, yy) and absi(xx - x) + absi(yy - y) <= 2 and g.t[MachiSim.idx(xx, yy)] == MachiSim.T_ROAD:
				return true
	return false


## A land-use plan (用途地域): houses upwind, shops along the 県道, industry and the power plant downwind on the
## south-east coastal flats, a park strip between them. "" = null in the JS.
static func land_use_plan(g: MachiSim, swap: bool = false) -> Array[String]:
	@warning_ignore("integer_division")
	var ry := g.edge_road / W
	var plan: Array[String] = []
	plan.resize(N)
	plan.fill("")
	var river_x: Array[int] = []
	river_x.resize(H)
	river_x.fill(W)
	for y in H:
		for x in W:
			if g.base[MachiSim.idx(x, y)] == MachiSim.B_RIVER:
				river_x[y] = x
				break
	for y in H:
		for x in W:
			var i := MachiSim.idx(x, y)
			var b := g.base[i]
			if b == MachiSim.B_SEA:
				continue
			if (y - ry) % 5 == 0 or x % 5 == 2:
				plan[i] = "road"
				continue
			if b == MachiSim.B_RIVER:
				continue
			var east := x > river_x[y]
			var k := "res"
			if absi(y - ry) <= 3 and not east:
				k = "com"
			if east and y >= ry - 3 and y < ry:
				k = "com"
			if east and y >= ry + 3:
				k = "ind"
			if east and (y == ry + 2 or y == ry + 3):
				k = "park"
			if swap:
				if k == "ind":
					k = "res"
				elif k == "res" and not east and y < ry - 2:
					k = "ind"
				elif k == "park":
					k = "res"
			plan[i] = k
	# reserve four 2x2 power-plant sites inside the industrial area, as far downwind as possible
	var sites := []
	for y in H - 1:
		for x in W - 1:
			var q := [MachiSim.idx(x, y), MachiSim.idx(x + 1, y), MachiSim.idx(x, y + 1), MachiSim.idx(x + 1, y + 1)]
			var per := false
			for d in PERIM:
				if MachiSim.in_b(x + d.x, y + d.y) and plan[MachiSim.idx(x + d.x, y + d.y)] == "road":
					per = true
					break
			var all_ind := true
			for j in q:
				if not (plan[j] == "ind" and g.base[j] == MachiSim.B_LAND):
					all_ind = false
					break
			if per and all_ind:
				var key := float(y) + float(x) * 0.1
				sites.append([-key if swap else key, x, y])
	sites = sort_desc(sites)
	var n := 0
	for s in sites:
		var x: int = s[1]
		var y: int = s[2]
		var q := [MachiSim.idx(x, y), MachiSim.idx(x + 1, y), MachiSim.idx(x, y + 1), MachiSim.idx(x + 1, y + 1)]
		var all_ind := true
		for j in q:
			if plan[j] != "ind":
				all_ind = false
				break
		if n >= 4 or not all_ind:
			continue
		for j in q:
			plan[j] = "plant"
		n += 1
	return plan


## A policy acts on the game before each month (playEpisode: policy(g); step(g)).
class Policy:
	extends RefCounted

	func act(_g: MachiSim) -> void:
		pass


## Rule knobs an agent can break: windAware, separate, powerAhead, tax, balance, police, parks.
class Planner:
	extends Policy
	var wind_aware := true
	var separate := true
	var power_ahead := true
	var tax := 7
	var balance := true
	var police := true
	var parks := true
	var r: MachiSim.Rng
	var plan: Array[String] = []

	func _init(seed_value: int, rules: Dictionary = {}) -> void:
		wind_aware = rules.get("windAware", true)
		separate = rules.get("separate", true)
		power_ahead = rules.get("powerAhead", true)
		tax = rules.get("tax", 7)
		balance = rules.get("balance", true)
		police = rules.get("police", true)
		parks = rules.get("parks", true)
		r = MachiSim.Rng.new(MachiSim.to_u32(float(seed_value) * 7919.0 + 3.0))

	func road_adj(g: MachiSim, i: int) -> bool:
		var x := i % W
		@warning_ignore("integer_division")
		var y := i / W
		for d in NB4:
			var xx := x + d.x
			var yy := y + d.y
			if MachiSim.in_b(xx, yy) and g.t[MachiSim.idx(xx, yy)] == MachiSim.T_ROAD:
				return true
		return false

	func extend_road_towards(g: MachiSim, kind: String) -> bool:
		var mask := PackedByteArray()
		mask.resize(N)
		mask.fill(0)
		var any := false
		for i in N:
			if plan[i] == kind and g.t[i] == 0:
				mask[i] = 1
				any = true
		if not any:
			return false
		if MachiAgents._by_dist.is_empty():
			MachiAgents._build_tables()
		var rb := -1
		var rs := 1e9
		for i in N:
			if plan[i] != "road" or g.t[i] != 0 or not road_adj(g, i):
				continue
			var x := i % W
			@warning_ignore("integer_division")
			var y := i / W
			if is_inf(g.cost_of("road", x, y)):
				continue
			# d = min over the targets of Math.hypot(target - i): the offsets are tried from the nearest (same values)
			var d := 1e9
			for k in MachiAgents._by_dist:
				@warning_ignore("integer_division")
				var dx: int = k / 47 - 23
				var dy: int = k % 47 - 23
				var tx := x - dx
				var ty := y - dy
				if MachiSim.in_b(tx, ty) and mask[MachiSim.idx(tx, ty)] != 0:
					d = MachiAgents._hyp[k]
					break
			d += r.next() * 0.2
			if d < rs:
				rs = d
				rb = i
		@warning_ignore("integer_division")
		return rb >= 0 and g.build("road", rb % W, rb / W)

	func has_space(g: MachiSim, k: String) -> bool:
		for i in N:
			if plan[i] == k and g.t[i] == 0:
				return true
		return false

	func act(g: MachiSim) -> void:
		if g.over:
			return
		if plan.is_empty():
			plan = MachiAgents.land_use_plan(g, not wind_aware)
			if not separate:
				var ks := ["res", "com", "ind"]
				for i in N:
					if plan[i] != "" and plan[i] != "road" and plan[i] != "plant":
						plan[i] = ks[floori(r.next() * 3.0)]
		if g.tax != tax:
			g.set_tax(tax)
		var need := g.power_need
		var cap := g.power_cap
		var want_plant := cap == 0 or ((need + 6 > cap) if power_ahead else (float(need) > float(cap) * 1.4 and cap < MachiSim.COAL_CAP))
		if want_plant:
			if g.funds < 3200:
				return
			var cands := []
			for y in H - 1:
				for x in W - 1:
					if is_inf(g.cost_of("coal", x, y)):
						continue
					var ok := true
					for yy in range(y, y + 2):
						for xx in range(x, x + 2):
							if plan[MachiSim.idx(xx, yy)] != "plant":
								ok = false
					if not ok:
						continue
					var touch := false
					for d in MachiAgents.PERIM:
						if MachiSim.in_b(x + d.x, y + d.y) and g.t[MachiSim.idx(x + d.x, y + d.y)] == MachiSim.T_ROAD:
							touch = true
							break
					if touch:
						cands.append([(float(y) if wind_aware else float(-y)) + r.next() * 0.5, x, y])
			cands = MachiAgents.sort_desc(cands)
			if not cands.is_empty():
				g.build("coal", cands[0][1], cands[0][2])
			else:
				extend_road_towards(g, "plant")
			return
		if police and g.funds > 1500:
			var crime_issue := false
			for p in g.problems:
				if p[0] == "crime" and p[1] > 25:
					crime_issue = true
					break
			if crime_issue:
				var best := -1
				var bs := -1e9
				for i in N:
					@warning_ignore("integer_division")
					if plan[i] != "" and plan[i] != "road" and not is_inf(g.cost_of("police", i % W, i / W)) and MachiAgents.road_near(g, i):
						var s := g.crime[i] + r.next()
						if s > bs and g.police[i] < 40.0:
							bs = s
							best = i
				if best >= 0:
					@warning_ignore("integer_division")
					g.build("police", best % W, best / W)
		if parks and g.funds > 4000:
			for i in N:
				@warning_ignore("integer_division")
				if plan[i] == "park" and g.t[i] == 0 and not is_inf(g.cost_of("park", i % W, i / W)):
					@warning_ignore("integer_division")
					g.build("park", i % W, i / W)
					break
		var order: Array[String] = ["res"]
		if balance:
			var dd := MachiAgents.sort_desc([[g.valve_r / float(MachiSim.VALVE_R), "res"], [g.valve_c / float(MachiSim.VALVE_CI), "com"], [g.valve_i / float(MachiSim.VALVE_CI), "ind"]])
			if dd[0][0] < 0.0 and g.month > 3:
				return
			order = []
			for e in dd:
				if e[0] > -0.2:
					order.append(e[1])
		var kind := "__none__" # undefined in the JS: matches no plan cell
		for k in order:
			if has_space(g, k):
				kind = k
				break
		if kind == "__none__" and not order.is_empty():
			kind = order[0]
		if cap > 0 and need + (4 if power_ahead else 0) >= cap and (power_ahead or need >= cap):
			return # save up for the next plant
		var budget := mini(6, floori(float(g.funds - 600) / 50.0))
		var roads_this_month := 0
		@warning_ignore("integer_division")
		var ry := g.edge_road / W
		while budget > 0:
			budget -= 1
			var best := -1
			var bs := -1e9
			for i in N:
				@warning_ignore("integer_division")
				if plan[i] != kind or g.t[i] != 0 or not MachiAgents.road_near(g, i) or is_inf(g.cost_of(kind, i % W, i / W)):
					continue
				var s := -MachiAgents.dist(i, 8, ry) + r.next() * 0.3
				if s > bs:
					bs = s
					best = i
			if best < 0:
				var was := roads_this_month
				roads_this_month += 1
				if was >= 2 or not extend_road_towards(g, kind):
					return
				continue
			@warning_ignore("integer_division")
			g.build(kind, best % W, best / W)


class RandomPolicy:
	extends Policy
	const TOOLS_POOL: Array[String] = ["road", "road", "road", "res", "com", "ind", "park", "coal", "police"]
	var r: MachiSim.Rng

	func _init(seed_value: int) -> void:
		r = MachiSim.Rng.new(MachiSim.to_u32(float(seed_value) * 104729.0 + 5.0))

	func act(g: MachiSim) -> void:
		for k in 4:
			var tool := TOOLS_POOL[floori(r.next() * TOOLS_POOL.size())]
			var x := floori(r.next() * W)
			var y := floori(r.next() * H)
			g.build(tool, x, y)


## Mono-tool ablations for the dominance check: they never combine systems, so they must not become a city.
class MonoToolPolicy:
	extends Policy
	var tool: String
	var r: MachiSim.Rng

	func _init(seed_value: int, tool_name: String) -> void:
		tool = tool_name
		r = MachiSim.Rng.new(MachiSim.to_u32(float(seed_value) * 15551.0 + float(tool_name.length())))

	func act(g: MachiSim) -> void:
		if g.over:
			return
		for k in 5:
			var x := floori(r.next() * W)
			var y := floori(r.next() * H)
			g.build(tool, x, y)


static func informed(seed_value: int) -> Planner:
	return Planner.new(seed_value)


static func make(name: String, seed_value: int) -> Policy:
	if name == "informed":
		return Planner.new(seed_value)
	if name == "random":
		return RandomPolicy.new(seed_value)
	if name == "idle":
		return Policy.new()
	if name.begins_with("mis:"):
		return Planner.new(seed_value, MISCONCEPTIONS[name.substr(4)])
	if name.begins_with("mono:"):
		return MonoToolPolicy.new(seed_value, name.substr(5))
	return null


## playEpisode(seed, policy): act, then step, until the term ends.
static func play_episode(seed_value: int, policy: Policy, no_wind: bool = false) -> MachiSim:
	var g := MachiSim.new_game(seed_value, no_wind)
	while not g.over:
		if policy:
			policy.act(g)
		g.step()
	return g
