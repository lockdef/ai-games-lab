extends SceneTree
## Time each phase of one month on a grown town (seed 2, informed, month 100), native headless.
func _init() -> void:
	var g := MachiSim.new_game(2)
	var pol := MachiAgents.informed(2)
	var tp := 0
	while g.month < 100:
		var a := Time.get_ticks_usec()
		pol.act(g)
		tp += Time.get_ticks_usec() - a
		g.step()
	print("policy avg us ", tp / 100)
	var names := ["derive_power", "compute_traffic", "compute_pollution", "compute_centre", "compute_land_value", "compute_crime", "valves", "evaluate"]
	for n in names:
		var a := Time.get_ticks_usec()
		for k in 20:
			g.call(n)
		print(n, " us ", (Time.get_ticks_usec() - a) / 20)
	var s := g.save_state()
	var a2 := Time.get_ticks_usec()
	for k in 20:
		var h := MachiSim.restore_state(s)
		h.step()
	print("step (restore+step) us ", (Time.get_ticks_usec() - a2) / 20)
	quit(0)
