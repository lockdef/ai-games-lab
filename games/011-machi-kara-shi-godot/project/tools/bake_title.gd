extends SceneTree
## Bake the title town of the default seed (7): play the informed bot for 12 years and save the state.
## godot --headless --path project --script res://tools/bake_title.gd
func _init() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://data"))
	for s in [7]:
		var g := MachiAgents.play_episode(s, MachiAgents.informed(s))
		var f := FileAccess.open("res://data/title_%d.bin" % s, FileAccess.WRITE)
		f.store_var(g.save_state())
		f.close()
		var back := MachiSim.restore_state(g.save_state())
		print("title town seed ", s, " pop ", g.pop, " hash ", g.hash_js(), " restored ", back.hash_js())
	quit(0)
