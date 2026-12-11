extends SceneTree
## Bit-exact check of the GDScript simulation against the three.js build (tools/golden/port-golden.json from
## tools/golden.mjs). Run headless:
##   godot --headless --path project --script res://tools/verify_port.gd -- [--quick] [--trace SUITE SEED] [--report FILE]
## Compares Math.hypot and Math.sin samples, the generated maps of 363 seeds, and for every playtest suite x 24 seeds
## a SHA-256 over the full state after every month, plus the final hash, population, funds, approval, city month,
## end and rank. Exit code 0 only when everything matches.

const SUITES: Array[String] = ["informed", "random", "idle", "mis:upwindIndustry", "mis:mixedZones", "mis:powerLate", "mis:highTax",
	"mis:onlyHouses", "mono:road", "mono:res", "mono:ind", "abl:noWind", "abl:noWind+upwind"]


func sha256_hex(b: PackedByteArray) -> String:
	var h := HashingContext.new()
	h.start(HashingContext.HASH_SHA256)
	h.update(b)
	return h.finish().hex_encode()


func policy_for(suite: String, seed_value: int) -> MachiAgents.Policy:
	if suite == "abl:noWind":
		return MachiAgents.make("informed", seed_value)
	if suite == "abl:noWind+upwind":
		return MachiAgents.make("mis:upwindIndustry", seed_value)
	return MachiAgents.make(suite, seed_value)


func episode(suite: String, seed_value: int, trace = null) -> Dictionary:
	var no_wind := suite.begins_with("abl:")
	var pol := policy_for(suite, seed_value)
	var g := MachiSim.new_game(seed_value, no_wind)
	var h := HashingContext.new()
	h.start(HashingContext.HASH_SHA256)
	var feed := func() -> void:
		var b := g.state_bytes()
		h.update(b)
		if trace != null:
			trace.append(sha256_hex(b).substr(0, 16))
	feed.call()
	while not g.over:
		pol.act(g)
		g.step()
		feed.call()
	var r := g.result_of()
	return {"seed": seed_value, "digest": h.finish().hex_encode(), "hash": g.hash_js(), "month": g.month, "pop": g.pop, "funds": g.funds,
		"approval": g.approval, "cityMonth": g.city_month, "end": g.end_reason, "rank": r.rank}


func _init() -> void:
	var args := OS.get_cmdline_user_args()
	var root := ProjectSettings.globalize_path("res://").path_join("..")
	var golden: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(root.path_join("tools/golden/port-golden.json")))
	var fails: Array[String] = []
	var t0 := Time.get_ticks_msec()

	if args.has("--trace"):
		var k := args.find("--trace")
		var tr: Array = []
		var res := episode(args[k + 1], int(args[k + 2]), tr)
		res["trace"] = tr
		print(JSON.stringify(res))
		quit(0)
		return

	# 1. Math.hypot and Math.sin on the arguments the game uses
	var bad_h := 0
	for hx in golden.hypot:
		var b: PackedByteArray = String(hx).hex_decode()
		if MachiSim.js_hypot(b.decode_double(0), b.decode_double(8)) != b.decode_double(16):
			bad_h += 1
	var bad_s := 0
	for hx in golden.sin:
		var b: PackedByteArray = String(hx).hex_decode()
		if sin(b.decode_double(0)) != b.decode_double(8):
			bad_s += 1
	if bad_h:
		fails.append("hypot %d/%d differ" % [bad_h, golden.hypot.size()])
	print("hypot samples ", golden.hypot.size(), " differ ", bad_h, " | sin samples ", golden.sin.size(), " differ ", bad_s)

	# 2. generated maps (base, river, coast, forest, 県道, and the derived month-0 state)
	var bad_m := 0
	for m in golden.maps:
		var g := MachiSim.new_game(int(m.seed))
		if sha256_hex(g.state_bytes()) != m.digest or g.edge_road != int(m.edgeRoad):
			bad_m += 1
			if bad_m <= 3:
				print("  map differs: seed ", m.seed)
	if bad_m:
		fails.append("maps %d/%d differ" % [bad_m, golden.maps.size()])
	print("maps ", golden.maps.size(), " differ ", bad_m)

	# 3. every suite x seed, month by month
	var quick := args.has("--quick")
	var report := {}
	var gd_rows := {} # this port's own results per suite (the GA checks below use these, not the JS numbers)
	var episodes := 0
	var bad_e := 0
	for suite in SUITES:
		var rows: Array = golden.suites[suite]
		var ts := Time.get_ticks_msec()
		var bad_here := 0
		var pops := 0
		var cities := 0
		var n := 0
		for row in rows:
			var sd := int(row.seed)
			if quick and suite != "informed" and sd > 4:
				continue
			var res := episode(suite, sd)
			if not gd_rows.has(suite):
				gd_rows[suite] = []
			gd_rows[suite].append(res)
			episodes += 1
			n += 1
			pops += res.pop
			if res.cityMonth >= 0:
				cities += 1
			var same: bool = res.digest == row.digest and res.hash == row.hash and res.pop == int(row.pop) and res.funds == int(row.funds) \
				and res.approval == int(row.approval) and res.cityMonth == int(row.cityMonth) and res.rank == row.rank \
				and res.end == (row.end if row.end != null else "")
			if not same:
				bad_here += 1
				bad_e += 1
				if bad_here <= 2:
					print("  MISMATCH ", suite, " seed ", sd, " gd ", res, " js ", row)
		report[suite] = {"episodes": n, "mismatch": bad_here, "meanPop": roundi(float(pops) / max(1, n)), "cities": cities, "ms": Time.get_ticks_msec() - ts}
		print("%-20s episodes %2d mismatch %d meanPop %6d city %2d  %5d ms" % [suite, n, bad_here, report[suite].meanPop, cities, report[suite].ms])
	if bad_e:
		fails.append("episodes %d/%d differ" % [bad_e, episodes])

	# 4. determinism, save -> restore, the env API
	var det: Array[String] = []
	for k in 3:
		det.append(MachiAgents.play_episode(31, MachiAgents.informed(31)).hash_js())
	var g0 := MachiAgents.play_episode(32, MachiAgents.informed(32))
	var restored := MachiSim.restore_state(g0.save_state())
	var g7 := MachiSim.new_game(7)
	var legal7 := g7.legal_actions().size()
	g7.step()
	var legal8 := MachiSim.new_game(8).legal_actions().size()
	var det_ok: bool = det[0] == det[1] and det[1] == det[2] and det[0] == golden.determinism.seed31[0]
	var sr_ok: bool = restored.hash_js() == g0.hash_js() and g0.hash_js() == golden.determinism.seed32hash and restored.state_bytes() == g0.state_bytes()
	var env_ok: bool = legal7 == int(golden.env.seed7legal) and legal8 == int(golden.env.seed8legal) and g7.hash_js() == golden.env.seed7step
	if not det_ok:
		fails.append("determinism")
	if not sr_ok:
		fails.append("save/restore")
	if not env_ok:
		fails.append("env legal actions / first step")
	print("determinism ", det, " ok ", det_ok, " | save/restore ok ", sr_ok, " | legal(7) ", legal7, " legal(8) ", legal8, " env ok ", env_ok)

	# 5. Game-Anything-style checks 4-6 on the GDScript core (same numbers as the JS when the port is exact)
	var ga := {}
	if not quick:
		var mean := func(a: Array) -> float:
			var t := 0.0
			for x in a:
				t += x
			return t / maxf(1, a.size())
		var pops := {}
		var cities := {}
		for suite in SUITES:
			var rows: Array = gd_rows[suite]
			pops[suite] = rows.map(func(r): return float(r.pop))
			cities[suite] = rows.filter(func(r): return int(r.cityMonth) >= 0).size() / float(rows.size())
		var inf_mean: float = mean.call(pops.informed)
		var mono := []
		for tool in ["road", "res", "ind"]:
			mono.append({"tool": tool, "city": cities["mono:" + tool], "pop": mean.call(pops["mono:" + tool])})
		ga.dominance = {"mono": mono, "idleCity": cities.idle, "pass": mono.all(func(m): return m.city < 0.1) and cities.idle < 0.1}
		var mis := []
		for k in MachiAgents.MISCONCEPTIONS:
			var p: float = mean.call(pops["mis:" + k])
			var row := {"name": k, "city": cities["mis:" + k], "pop": p, "cityGap": cities.informed - cities["mis:" + k], "popRatio": p / inf_mean}
			row.pass = row.cityGap >= 0.3 or row.popRatio <= 0.7
			mis.append(row)
		var normal_gap: float = inf_mean - mean.call(pops["mis:upwindIndustry"])
		var nowind_gap: float = mean.call(pops["abl:noWind"]) - mean.call(pops["abl:noWind+upwind"])
		var wind_change := absf(normal_gap - nowind_gap) / maxf(1.0, absf(normal_gap))
		ga.groundTruth = {"mis": mis, "normalGap": normal_gap, "noWindGap": nowind_gap, "windChange": wind_change, "pass": mis.all(func(r): return r.pass) and wind_change >= 0.2}
		var held := {"random": [], "upwind": [], "informed": []}
		for sd in range(5000, 5024):
			held.random.append(float(MachiAgents.play_episode(sd, MachiAgents.make("random", sd)).pop))
			held.upwind.append(float(MachiAgents.play_episode(sd, MachiAgents.make("mis:upwindIndustry", sd)).pop))
			held.informed.append(float(MachiAgents.play_episode(sd, MachiAgents.make("informed", sd)).pop))
		var ci := func(d: Array) -> Array:
			var m: float = mean.call(d)
			var v := 0.0
			for x in d:
				v += (x - m) * (x - m)
			var sd2 := sqrt(v / maxf(1, d.size() - 1))
			return [m - 1.96 * sd2 / sqrt(d.size()), m + 1.96 * sd2 / sqrt(d.size())]
		var du := []
		var di := []
		for i in 24:
			du.append(held.upwind[i] - held.random[i])
			di.append(held.informed[i] - held.upwind[i])
		var ci_ur: Array = ci.call(du)
		var ci_iu: Array = ci.call(di)
		var means := [mean.call(held.random), mean.call(held.upwind), mean.call(held.informed)]
		ga.mastery = {"means": means, "ciUR": ci_ur, "ciIU": ci_iu, "pass": means[0] < means[1] and means[1] < means[2] and ci_ur[0] > 0 and ci_iu[0] > 0}
		ga.reproducible = {"hashes": det, "saveRestore": sr_ok, "legal": legal7, "pass": det_ok and sr_ok and env_ok}
		print("ga: dominance ", ga.dominance.pass, " groundTruth ", ga.groundTruth.pass, " (wind ", snappedf(wind_change * 100.0, 0.1), "%) mastery ", ga.mastery.pass, " means ", means.map(func(x): return roundi(x)))

	var out := {"engine": Engine.get_version_info().string, "ga": ga, "quick": quick, "episodes": episodes, "episode_mismatch": bad_e,
		"hypot_mismatch": bad_h, "sin_mismatch": bad_s, "map_mismatch": bad_m, "maps": golden.maps.size(), "suites": report,
		"determinism": det_ok, "save_restore": sr_ok, "env": env_ok, "ms": Time.get_ticks_msec() - t0, "fails": fails,
		"golden_generated": golden.generated}
	var k2 := args.find("--report")
	if k2 >= 0:
		var f := FileAccess.open(args[k2 + 1], FileAccess.WRITE)
		f.store_string(JSON.stringify(out, "  "))
		f.close()
	if fails.is_empty():
		print("PORT VERIFIED: bit-exact with the JS core (", episodes, " episodes, ", out.ms, " ms)")
		quit(0)
	else:
		print("PORT MISMATCH: ", ", ".join(fails))
		quit(1)
