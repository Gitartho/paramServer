#include "control.hpp"
#include "tree.hpp"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <functional>
#include <stdexcept>
#include <stop_token>
#include <string>
#include <thread>
#include <utility>
#include <vector>

namespace {
constexpr std::chrono::milliseconds period{50};
constexpr double dt = std::chrono::duration<double>(period).count(); // seconds per cycle
constexpr double roomTemperature = 20.0;  // °C
constexpr double heaterPower = 80.0;     // W
constexpr double heatLoss = 1.0;         // W/K
constexpr double heatedEquilibrium = roomTemperature + heaterPower / heatLoss;

struct ThermalPaths {
    std::string target;
    std::string actual;
    std::string heater;
    std::string band;
    std::string pid;
    std::string kp;
    std::string ki;
    std::string kd;
    std::string cp;
    std::string extra;
    std::vector<std::string> inputs;
};

// Resolve each role once at startup. Only the thermostat knows which roles it needs.
std::string resolvePath(const Json& definitions, const Json& mapping, const char* role,
                        bool expectsBoolean = false) {
    const std::string path = mapping.at(role).get<std::string>();
    if (definitions.at(path).at("default").is_boolean() != expectsBoolean) {
        throw std::runtime_error("Wrong type for " + path);
    }
    return path;
}

ThermalPaths resolveThermalPaths(const Json& definitions, const Json& mapping) {
    ThermalPaths paths;
    paths.target = resolvePath(definitions, mapping, "Target");
    paths.actual = resolvePath(definitions, mapping, "Actual");
    paths.heater = resolvePath(definitions, mapping, "Heater", true);
    paths.band = resolvePath(definitions, mapping, "Band");
    paths.pid = resolvePath(definitions, mapping, "PID", true);
    paths.kp = resolvePath(definitions, mapping, "Kp");
    paths.ki = resolvePath(definitions, mapping, "Ki");
    paths.kd = resolvePath(definitions, mapping, "Kd");
    paths.cp = resolvePath(definitions, mapping, "Cp");
    paths.extra = resolvePath(definitions, mapping, "Extra");

    // Check the allowed ranges so later client writes cannot invalidate the model.
    if (definitions.at(paths.cp).at("min") <= 0 || definitions.at(paths.band).at("min") <= 0) {
        throw std::runtime_error("Cp and Band must stay positive");
    }
    const Json& temperature = definitions.at(paths.actual);
    if (temperature.at("min") > roomTemperature || temperature.at("max") < heatedEquilibrium) {
        throw std::runtime_error("Actual must cover 20 to 100 degrees");
    }

    // Build the list once for the single, consistent read at the start of each cycle.
    paths.inputs = {paths.target, paths.actual, paths.heater, paths.band, paths.pid,
                    paths.kp, paths.ki, paths.kd, paths.cp};
    return paths;
}

// Solve Cp * dT/dt = power - heatLoss * (T - roomTemperature) over one step.
// With constant heater power and heat capacity Cp (J/K), T approaches equilibrium
// exponentially. expm1 retains precision for small steps and lerp interpolates in °C.
double advanceTemperature(double temperature, bool heaterOn, double Cp) {
    const double equilibrium = heaterOn ? heatedEquilibrium : roomTemperature;
    const double timeConstant = Cp / heatLoss; // seconds
    const double fraction = -std::expm1(-dt / timeConstant);
    return std::lerp(temperature, equilibrium, fraction);
}

void runThermalControl(std::stop_token stop, Tree& tree, const ThermalPaths& paths) {
    std::chrono::steady_clock::time_point nextDeadline = std::chrono::steady_clock::now();
    double integral = 0.0;        // Integral contribution to the switching signal (°C).
    double temperatureRate = 0.0; // Measured change over the previous step (°C/s).

    while (!stop.stop_requested()) {
        const Json state = tree.read(paths.inputs);
        const double target = state.at(paths.target).get<double>();
        const double temperature = state.at(paths.actual).get<double>();
        const double band = state.at(paths.band).get<double>();
        const double Cp = state.at(paths.cp).get<double>();
        bool heaterOn = state.at(paths.heater).get<bool>();

        // Positive error calls for heat. Both modes use the same on/off switch.
        const double error = target - temperature;
        double signal = error;
        if (state.at(paths.pid).get<bool>()) {
            const double Kp = state.at(paths.kp).get<double>(); // dimensionless
            const double Ki = state.at(paths.ki).get<double>(); // 1/s
            const double Kd = state.at(paths.kd).get<double>(); // s

            // Limit integral buildup. Differentiate the measurement so a target
            // change alone cannot cause a spike in the derivative term.
            integral = std::clamp(integral + error * dt * Ki, -band, band);
            signal = Kp * error + integral - Kd * temperatureRate;
        } else {
            integral = 0.0;
        }

        // Inside the hysteresis band, retain the previous heater state.
        if (signal >= band) {
            heaterOn = true;
        } else if (signal <= -band) {
            heaterOn = false;
        }

        const double updated = advanceTemperature(temperature, heaterOn, Cp);
        temperatureRate = (updated - temperature) / dt;
        tree.publish({{paths.actual, updated}, {paths.heater, heaterOn}, {paths.extra, updated * 2.0}});

        // Advance the previous deadline so computation time does not accumulate as drift.
        nextDeadline += period;
        std::this_thread::sleep_until(nextDeadline);
    }
}
} // namespace

std::jthread startControl(Tree& tree, const Json& controller) {
    if (controller.at("type") != "thermal") {
        throw std::runtime_error("Unknown controller type");
    }

    ThermalPaths paths = resolveThermalPaths(tree.snapshot(), controller.at("paths"));
    // jthread supplies the stop token. It owns the moved paths and borrows the
    // caller's tree through std::ref so HTTP and control use the same values.
    return std::jthread(runThermalControl, std::ref(tree), std::move(paths));
}
