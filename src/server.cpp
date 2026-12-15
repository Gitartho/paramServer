#include "server.hpp"
#include "tree.hpp"
#include <cstddef>
#include <httplib.h>
#include <stdexcept>
#include <string>

// Return the HTTP status for a single parameter write.
static int handleWrite(Tree& tree, const std::string& requestBody) {
    // Disable parse exceptions so malformed JSON follows the same 400 response path.
    const Json body = Json::parse(requestBody, nullptr, false);
    if (!body.contains("path") || !body.at("path").is_string() || !body.contains("value")) {
        return 400;
    }

    const std::string path = body.at("path").get<std::string>();
    return tree.writeFromClient(path, body.at("value"));
}

void serve(Tree& tree, int port) {
    constexpr std::size_t maxPayloadBytes = 4096;
    httplib::Server server;
    server.set_payload_max_length(maxPayloadBytes);
    if (!server.set_mount_point("/", "./assets")) {
        throw std::runtime_error("Missing assets directory");
    }

    // The server owns these callbacks for the duration of serve(). Both borrow the same tree.
    server.Get("/api/parameters", [&tree](const httplib::Request&, httplib::Response& response) {
        response.set_header("Cache-Control", "no-store");
        response.set_content(tree.snapshot().dump(), "application/json");
    });
    server.Put("/api/parameters",
               [&tree](const httplib::Request& request, httplib::Response& response) {
                   response.status = handleWrite(tree, request.body);
               });

    if (!server.listen("127.0.0.1", port)) {
        throw std::runtime_error("Cannot listen on requested port");
    }
}
