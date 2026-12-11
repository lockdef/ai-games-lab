class_name TitleTown
extends RefCounted
## The town behind the title card: what this seed's town becomes under the informed bot after 12 years.
## For the default seed the finished state is baked by tools/bake_title.gd (same simulation, saved as a var file),
## so the title shows at once in the browser; other seeds are simulated on the spot.

static func load_or_play(seed_value: int) -> MachiSim:
	var path := "res://data/title_%d.bin" % seed_value
	if FileAccess.file_exists(path):
		var f := FileAccess.open(path, FileAccess.READ)
		var o: Dictionary = f.get_var()
		return MachiSim.restore_state(o)
	return MachiAgents.play_episode(seed_value, MachiAgents.informed(seed_value))
