# ParamServer

A local C++20 parameter server and simulated thermostat. On Linux, install
GCC 13 or compatible, GNU Make and Python 3.10+ (tests only). The repository
includes cpp-httplib 0.20.1 and nlohmann/json 3.11.3 under vendor/.

From the repository root, run `make` to build, `make test` to run integration
tests and `make run` to start. Open http://127.0.0.1:8080 and press Ctrl+C
in the terminal to stop. Use `./paramserver parameters.json 8090` for another port.

Change Target and click Set. The chart keeps 60 seconds of samples per tab.
Select rows to overlay values on a shared scale. Off is 0 and On is 1.

## Parameter tree

The server loads all parameter definitions from JSON at startup. Runtime changes
last until restart. To run without a control task, save this as `motor.json`
and run `./paramserver motor.json 8080` with the same executable.

```json
[
  {"path": "/motor/run", "default": false, "writable": true},
  {"path": "/motor/rpm", "default": 0, "writable": false, "min": 0, "max": 3000, "plot": true}
]
```

Each path must be unique and start with `/`. Use boolean or numeric defaults.
Numbers require inclusive `min` and `max` bounds. `writable` controls browser
and API writes. Optional `unit` and `plot` set the display unit and initial
chart selection. The motor example has no simulation, so RPM stays at zero.

The object form in `parameters.json` wraps the same array in `parameters` and
optionally selects a task with `controller`. The bundled `thermal` task resolves
its roles through `controller.paths`. To rename a path, change the definition
and its mapping together. Omit `controller` to disable the task.

GET /api/parameters returns definitions and current values keyed by path.
For example, change the target with

```sh
curl -i -X PUT http://127.0.0.1:8080/api/parameters \
  -H 'Content-Type: application/json' -d '{"path":"/thermal/Target","value":35}'
```

The server binds to loopback and has no authentication. Use for local simulation only.

## Writing a cyclic task

The HTTP service in `src/server.cpp` and the example task in `src/control.cpp`
run in one process. The `startControl` function in `src/control.cpp` selects the
task. Add new C++ algorithms and their startup logic in the control module. The HTTP service, tree and dashboard are independent of the algorithm.

Include `src/tree.hpp` and pass the shared `Tree&` to the task. For example,
a simple motor task could use the paths above in each cycle.

```cpp
const auto values = tree.read({"/motor/run"});
const bool running = values.at("/motor/run").get<bool>();
tree.publish({{"/motor/rpm", running ? 1200 : 0}});
```

Reads copy the requested values under one lock. Trusted tasks may publish to
client-read-only paths. A missing path, wrong type or out-of-range value
rejects the whole publication with an exception. Validate task requirements
at startup before starting a worker thread.

## Thermal example

The simulation runs every 50 ms and has no hard real-time guarantees.

The heater switches on below Target minus Band and off above Target plus Band.
PID mode applies those switching thresholds to a weighted error signal
with bounded integral and derivative on measurement. Cp is heat capacity
in J/K. Cooling is passive, so lowering the target takes longer than heating.
