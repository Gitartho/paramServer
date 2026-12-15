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
    static bool valid(const Json& parameter, const Json& value) {
        if (parameter.at("default").is_boolean()) {
            return value.is_boolean();
        }
        return value.is_number() && value >= parameter.at("min") && value <= parameter.at("max");
    }

public:
    explicit Tree(const Json& config) {
        if (!config.is_array()) {
            throw std::runtime_error("Expected an array of parameters");
        }

        for (Json parameter : config) {
            const std::string path = parameter.at("path").get<std::string>();
            const Json defaultValue = parameter.at("default");
            if (path.size() < 2 || path.front() != '/' || entries.contains(path) ||
                !parameter.at("writable").is_boolean()) {
                throw std::runtime_error("Invalid or duplicate parameter " + path);
            }

            // Only numeric parameters require bounds. Check them before testing the default.
            if (!defaultValue.is_boolean() &&
                (!parameter.at("min").is_number() || !parameter.at("max").is_number())) {
                throw std::runtime_error("Invalid or duplicate parameter " + path);
            }
            if (!valid(parameter, defaultValue)) {
                throw std::runtime_error("Invalid or duplicate parameter " + path);
            }

            parameter["value"] = defaultValue;
            entries[path] = parameter;
        }
    }

    // Return a copy so HTTP workers can serialize it after releasing the lock.
    Json snapshot() {
        std::lock_guard<std::mutex> lock(mutex);
        return entries;
    }

    // Enforce client permissions and return the HTTP status for the PUT request.
    int writeFromClient(const std::string& path, const Json& value) {
        std::lock_guard<std::mutex> lock(mutex);
        if (!entries.contains(path)) {
            return 404;
        }

        Json& parameter = entries.at(path);
        if (!parameter.at("writable").get<bool>()) {
            return 403;
        }
        if (!valid(parameter, value)) {
            return 400;
        }

        parameter["value"] = value;
        return 204;
    }

    // Copy only the requested values under one lock for a consistent cycle.
    Json read(const std::vector<std::string>& paths) {
        std::lock_guard<std::mutex> lock(mutex);
        Json values = Json::object();
        for (const std::string& path : paths) {
            values[path] = entries.at(path).at("value");
        }
        return values;
    }

    // Trusted tasks can publish client-read-only values. Keep the same lock across
    // both passes so invalid batches change nothing and readers see a complete update.
    void publish(const Json& updates) {
        if (!updates.is_object()) {
            throw std::invalid_argument("Expected an object keyed by path");
        }

        std::lock_guard<std::mutex> lock(mutex);
        for (Json::const_iterator update = updates.begin(); update != updates.end(); ++update) {
            const std::string& path = update.key();
            if (!entries.contains(path) || !valid(entries.at(path), update.value())) {
                throw std::invalid_argument("Invalid update for " + path);
            }
        }
        for (Json::const_iterator update = updates.begin(); update != updates.end(); ++update) {
            entries.at(update.key()).at("value") = update.value();
        }
    }
};
