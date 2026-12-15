#include "control.hpp"
#include <algorithm>
#include <chrono>
#include <cmath>

using namespace std::chrono_literals;

static std::jthread startThermalControl(Tree& tree, const Json& paths) {
    // Resolve the thermostat's roles once, before starting the worker.
    const auto definitions = tree.snapshot();
    std::vector<std::string> inputs;
    auto bind = [&](const char* role, bool binary = false) {
        auto path = paths.at(role).get<std::string>();
        if (definitions.at(path).at("default").is_boolean() != binary)
            throw std::runtime_error("Wrong type for " + path);
        inputs.push_back(path);
        return path;
    };
    const auto target = bind("Target"), actual = bind("Actual"), heater = bind("Heater", true);
    const auto band = bind("Band"), pid = bind("PID", true);
    const auto kp = bind("Kp"), ki = bind("Ki"), kd = bind("Kd"), cp = bind("Cp");

    if (definitions.at(cp).at("min") <= 0 || definitions.at(band).at("min") <= 0)
        throw std::runtime_error("Cp and Band must stay positive");
    if (definitions.at(actual).at("min") > 20 || definitions.at(actual).at("max") < 100)
        throw std::runtime_error("Actual must cover 20 to 100 degrees");

    // Copy the resolved paths into the worker. Only the tree is shared with HTTP workers.
    return std::jthread([=, &tree](std::stop_token stop) {
        constexpr double dt = 0.05;
        auto next = std::chrono::steady_clock::now();
        double integral = 0, rate = 0;
        while (!stop.stop_requested()) {
            const auto state = tree.read(inputs);
            double temperature = state.at(actual), threshold = state.at(band);
            bool on = state.at(heater);
            double error = state.at(target).get<double>() - temperature;
            double signal = error;
            if (state.at(pid).get<bool>()) {
                // Limit integral buildup and use the measured temperature rate for D
                // so a target change alone cannot cause a derivative spike.
                integral = std::clamp(integral + error * dt * state.at(ki).get<double>(),
                                      -threshold, threshold);
                signal = state.at(kp).get<double>() * error + integral -
                         state.at(kd).get<double>() * rate;
            } else {
                integral = 0;
            }
            // Hysteresis keeps the previous heater state between the two thresholds.
            if (signal >= threshold)
                on = true;
            else if (signal <= -threshold)
                on = false;

            // 80 W heater, 1 W/K cooling to a 20 °C room.
            const double equilibrium = on ? 100.0 : 20.0;
            // At 1 W/K the time constant in seconds equals Cp in J/K.
            // expm1 preserves precision for small steps toward equilibrium.
            const double fraction = -std::expm1(-dt / state.at(cp).get<double>());
            const double updated = std::lerp(temperature, equilibrium, fraction);
            rate = (updated - temperature) / dt;
            tree.publish({{actual, updated}, {heater, on}, {dummy, on}});
            // Advance the previous deadline so computation time does not accumulate as drift.
            next += 50ms;
            std::this_thread::sleep_until(next);
        }
    });
}
std::jthread startControl(Tree& tree, const Json& controller) {
    if (controller.at("type") == "thermal")
        return startThermalControl(tree, controller.at("paths"));
    throw std::runtime_error("Unknown controller type");
}
