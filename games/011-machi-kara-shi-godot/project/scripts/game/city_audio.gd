class_name CityAudio
extends Node
## Sound for 「町から市へ」: the 15 Audio Studio MCP takes (Stable Audio Open) of the three.js build and one mix table,
## sound/mix.json, shared with the record-mode log (port of audio.js). Buses: SFX, UI, Music under Master.
## Gains follow setTargetAtTime (exponential approach) so loops, cross-fades and ducking match the original mix.

const SOUND_FILES: Array[String] = ["place_road", "place_zone", "place_plant", "bulldoze", "build_up", "ui_tick", "month_tick", "kessan",
	"city_fanfare", "alert", "result_good", "result_bad", "amb_town", "bgm_town", "bgm_result"]
const LOOPS: Array[String] = ["amb_town", "bgm_town", "bgm_result"]

var mix: Dictionary = {}
var streams := {}
var muted := false
var pool: Array[AudioStreamPlayer] = []
var pool_i := 0
var loops := {}
var loop_on := {}
var scene_name := ""
var last := {}
var rng_state := 1
var log: Array = []
var logging := false
var rec_film := true
var now_fn := Callable()
var clock := 0.0
var last_drive := -1.0
var last_playing := false
var music_gain := 0.398
var music_target := 0.398
var music_tau := 0.04
var duck_release_at := -1.0
var bus_sfx := 0
var bus_ui := 0
var bus_music := 0


func setup(seed_value: int) -> void:
	rng_state = (seed_value * 2654435761) & 0xFFFFFFFF
	if rng_state == 0:
		rng_state = 1
	var f := FileAccess.open("res://sound/mix.json", FileAccess.READ)
	if f:
		mix = JSON.parse_string(f.get_as_text())
	bus_sfx = _bus("SFX", 1.0)
	bus_ui = _bus("UI", float(mix.get("uiBus", 0.72)))
	bus_music = _bus("Music", float(mix.get("musicBus", 0.398)))
	music_gain = float(mix.get("musicBus", 0.398))
	music_target = music_gain
	AudioServer.set_bus_volume_db(0, linear_to_db(float(mix.get("master", 0.8))))
	for n in SOUND_FILES:
		var s = load("res://sound/%s.ogg" % n)
		if s:
			if LOOPS.has(n):
				s = s.duplicate()
				s.loop = true
			streams[n] = s
	for i in 14:
		var p := AudioStreamPlayer.new()
		add_child(p)
		pool.append(p)


func _bus(name: String, gain: float) -> int:
	var i := AudioServer.get_bus_index(name)
	if i < 0:
		AudioServer.add_bus()
		i = AudioServer.bus_count - 1
		AudioServer.set_bus_name(i, name)
		AudioServer.set_bus_send(i, "Master")
	AudioServer.set_bus_volume_db(i, linear_to_db(gain))
	return i


func now() -> float:
	return now_fn.call() if now_fn.is_valid() else clock


func _rand() -> float:
	var s := rng_state
	s ^= (s << 13) & 0xFFFFFFFF
	s ^= s >> 17
	s ^= (s << 5) & 0xFFFFFFFF
	rng_state = s
	return float(s) / 4294967296.0


func set_muted(m: bool) -> bool:
	muted = m
	AudioServer.set_bus_mute(0, muted)
	return muted


func toggle_mute() -> bool:
	return set_muted(not muted)


func _gate(key: String, ms: float) -> bool:
	var t := now() * 1000.0
	if t - float(last.get(key, -1e9)) < ms:
		return false
	last[key] = t
	return true


func _cue(name: String) -> Dictionary:
	var cues: Dictionary = mix.get("cues", {})
	return cues.get(name, {"gain": 0.7, "rate": 1.0})


func play(name: String) -> bool:
	var cue := _cue(name)
	var gate: float = cue.get("gateMs", mix.get("retriggerMs", 45))
	if gate > 0.0 and not _gate(name, gate):
		return false
	var rate: float = cue.get("rate", 1.0)
	if cue.has("jitterRate"):
		rate *= 1.0 + (_rand() * 2.0 - 1.0) * float(cue.jitterRate)
	var gain: float = cue.get("gain", 0.7)
	var bus: String = cue.get("bus", "sfx")
	if logging and rec_film:
		log.append({"t": snappedf(now(), 0.0001), "call": "play", "name": name, "gain": gain, "rate": snappedf(rate, 0.0001), "delay": 0, "bus": bus})
	if cue.get("duck", false):
		duck()
	if not streams.has(name):
		return true
	var p := pool[pool_i]
	pool_i = (pool_i + 1) % pool.size()
	p.stop()
	p.stream = streams[name]
	p.volume_db = linear_to_db(gain)
	p.pitch_scale = rate
	p.bus = "UI" if bus == "ui" else ("Music" if bus == "music" else "SFX")
	p.play()
	return true


func loop(name: String, on: bool) -> void:
	if logging and loop_on.get(name, false) != on:
		log.append({"t": snappedf(now(), 0.0001), "call": "loop", "name": name, "on": on})
	loop_on[name] = on
	var conf: Dictionary = mix.get("loops", {}).get(name, {})
	var is_music: bool = conf.get("music", false)
	var xf: float = mix.get("crossfadeSeconds", 1.5)
	if on and not loops.has(name) and streams.has(name):
		var p := AudioStreamPlayer.new()
		p.stream = streams[name]
		p.bus = "Music" if is_music else "SFX"
		p.pitch_scale = conf.get("baseRate", 1.0)
		var g0: float = conf.get("baseGain", conf.get("gain", 0.2))
		var lp := {"p": p, "music": is_music, "gain": 0.0 if is_music else g0, "target": conf.get("gain", 1.0) if is_music else g0, "tau": xf / 3.0, "stop_at": -1.0}
		p.volume_db = linear_to_db(maxf(lp.gain, 0.0001))
		add_child(p)
		p.play()
		loops[name] = lp
	elif not on and loops.has(name):
		var lp: Dictionary = loops[name]
		if lp.music:
			lp.target = 0.0
			lp.tau = xf / 3.0
			lp.stop_at = clock + xf
			loops.erase(name)
			loops["~" + name + str(Time.get_ticks_usec())] = lp
		else:
			lp.p.queue_free()
			loops.erase(name)


func drive(pop_ratio: float, playing: bool) -> void:
	var rounded := snappedf(pop_ratio, 0.001)
	if logging and (absf(rounded - last_drive) > 0.015 or playing != last_playing):
		log.append({"t": snappedf(now(), 0.0001), "call": "drive", "popRatio": rounded, "playing": playing})
	last_drive = rounded
	last_playing = playing
	loop("amb_town", playing)
	if loops.has("amb_town"):
		var conf: Dictionary = mix.get("loops", {}).get("amb_town", {})
		var mn: float = conf.get("minGain", 0.15)
		var mx: float = conf.get("maxGain", 0.5)
		loops.amb_town.target = mn + clampf(pop_ratio, 0.0, 1.0) * (mx - mn) if playing else 0.0
		loops.amb_town.tau = mix.get("driveTimeConstant", 0.2)


func duck() -> void:
	if logging and rec_film:
		log.append({"t": snappedf(now(), 0.0001), "call": "duck", "scale": mix.get("duckScale", 0.35)})
	var base: float = mix.get("musicBus", 0.398)
	music_target = base * float(mix.get("duckScale", 0.35))
	music_tau = mix.get("duckAttack", 0.04)
	duck_release_at = clock + float(mix.get("duckHoldSeconds", 1.2))


func scene(name: String, force := false) -> void:
	if not force and scene_name == name:
		return
	scene_name = name
	var conf: Dictionary = mix.get("scenes", {}).get(name, {})
	if logging:
		log.append({"t": snappedf(now(), 0.0001), "call": "scene", "name": name, "music": conf.get("music", null), "duck": conf.get("duck", false)})
	for n in ["bgm_town", "bgm_result"]:
		loop(n, conf.get("music", "") == n)
	if conf.get("duck", false):
		duck()


func update(dt: float) -> void:
	clock += dt
	if duck_release_at >= 0.0 and clock >= duck_release_at:
		duck_release_at = -1.0
		music_target = mix.get("musicBus", 0.398)
		music_tau = mix.get("duckRelease", 0.35)
	music_gain += (music_target - music_gain) * (1.0 - exp(-dt / maxf(0.001, music_tau)))
	AudioServer.set_bus_volume_db(bus_music, linear_to_db(maxf(music_gain, 0.0001)))
	var dead: Array = []
	for k in loops:
		var lp: Dictionary = loops[k]
		lp.gain += (float(lp.target) - float(lp.gain)) * (1.0 - exp(-dt / maxf(0.001, float(lp.tau))))
		lp.p.volume_db = linear_to_db(maxf(lp.gain, 0.0001))
		if lp.stop_at >= 0.0 and clock >= lp.stop_at:
			dead.append(k)
	for k in dead:
		loops[k].p.queue_free()
		loops.erase(k)
