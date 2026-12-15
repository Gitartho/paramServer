#pragma once

#include <json.hpp>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>

using Json = nlohmann::json;

class Tree {
    std::mutex mutex;
    // Each full path maps to its JSON definition plus the current runtime value.
    Json entries = Json::object();

    // The default determines the type for both client writes and task publications.
    static bool valid(const Json& p, const Json& value) {
        if (p.at("default").is_boolean())
            return value.is_boolean();
        return value.is_number() && value >= p.at("min") && value <= p.at("max");
    }

public:
    explicit Tree(const Json& config) {
        if (!config.is_array())
            throw std::runtime_error("Expected an array of parameters");
        for (auto p : config) {
            auto path = p.at("path").get<std::string>();
            auto value = p.at("default");
            if (path.size() < 2 || path.front() != '/' || entries.contains(path) ||
                !p.at("writable").is_boolean() ||
                (!value.is_boolean() && (!p.at("min").is_number() || !p.at("max").is_number())) ||
                !valid(p, value))
                throw std::runtime_error("Invalid or duplicate parameter " + path);
            p["value"] = value;
            entries[path] = p;
        }
    }

    // Return a copy so HTTP workers can serialize it after releasing the lock.
    Json snapshot() {
        std::lock_guard lock(mutex);
        return entries;
    }

    // Enforce client permissions and return the HTTP status for the PUT request.
    int writeFromClient(const std::string& path, const Json& value) {
        std::lock_guard lock(mutex);
        if (!entries.contains(path))
            return 404;
        auto& p = entries.at(path);
        if (!p.at("writable").get<bool>())
            return 403;
        if (!valid(p, value))
            return 400;
        p["value"] = value;
        return 204;
    }

    // Copy only the requested values under one lock for a consistent cycle.
    Json read(const std::vector<std::string>& paths) {
        std::lock_guard lock(mutex);
        Json values = Json::object();
        for (const auto& path : paths)
            values[path] = entries.at(path).at("value");
        return values;
    }

    // In-process tasks can publish client-read-only values. Validate the entire
    // batch before changing anything so readers never see a partial update.
    void publish(const Json& updates) {
        if (!updates.is_object())
            throw std::invalid_argument("Expected an object keyed by path");
        std::lock_guard lock(mutex);
        for (const auto& [path, value] : updates.items()) {
            if (!entries.contains(path) || !valid(entries.at(path), value))
                throw std::invalid_argument("Invalid update for " + path);
        }
        for (const auto& [path, value] : updates.items())
            entries.at(path).at("value") = value;
    }
};
