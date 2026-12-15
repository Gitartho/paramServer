#include "control.hpp"
#include "server.hpp"
#include "tree.hpp"
#include <fstream>
#include <iostream>

int main(int argc, char** argv) try {
    const auto config = Json::parse(std::ifstream(argc > 1 ? argv[1] : "parameters.json"));
    // A bare array runs the server alone. The object form can also select a controller.
    Tree tree(config.is_array() ? config : config.at("parameters"));

    // Declare the worker after the tree so it stops and joins before the tree is destroyed.
    std::jthread task;
    if (config.contains("controller"))
        task = startControl(tree, config.at("controller"));
    serve(tree, argc > 2 ? std::stoi(argv[2]) : 8080);
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
}
