#include "server.hpp"
#include "tree.hpp"
#include <httplib.h>

void serve(Tree& tree, int port) {
    httplib::Server server;
    server.set_payload_max_length(4096);
    if (!server.set_mount_point("/", "./assets"))
        throw std::runtime_error("Missing assets directory");
    server.Get("/api/parameters", [&](const auto&, auto& response) {
        response.set_header("Cache-Control", "no-store");
        response.set_content(tree.snapshot().dump(), "application/json");
    });
    server.Put("/api/parameters", [&](const httplib::Request& request, httplib::Response& response) {
        // With exceptions disabled, malformed JSON fails the field checks and returns 400.
        auto body = Json::parse(request.body, nullptr, false);
        response.status = 400;
        if (body.contains("path") && body.at("path").is_string() && body.contains("value"))
            response.status = tree.writeFromClient(body.at("path").get<std::string>(), body.at("value"));
    });
    if (!server.listen("127.0.0.1", port))
        throw std::runtime_error("Cannot listen on requested port");
}
