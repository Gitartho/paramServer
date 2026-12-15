#include "control.hpp"
#include "server.hpp"
#include "tree.hpp"
#include <exception>
#include <fstream>
#include <iostream>
#include <string>
#include <thread>

int main(int argc, char** argv) try {
    constexpr int defaultPort = 8080;
    const char* configPath = argc > 1 ? argv[1] : "parameters.json";
    const Json config = Json::parse(std::ifstream(configPath));

    // A bare array runs the server alone. The object form can also select a controller.
    const Json& parameters = config.is_array() ? config : config.at("parameters");
    Tree tree(parameters);

    // On scope exit, jthread requests a stop and waits for the worker to finish.
    // Declaring it after the tree keeps the shared data alive until then.
    std::jthread task;
    if (config.contains("controller")) {
        task = startControl(tree, config.at("controller"));
    }

    const int port = argc > 2 ? std::stoi(argv[2]) : defaultPort;
    serve(tree, port);
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
}
