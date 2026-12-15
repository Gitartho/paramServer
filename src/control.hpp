#pragma once

#include "tree.hpp"
#include <thread>

// Validate the configured task before launching it. The caller owns the returned
// thread and must keep the shared tree alive until the thread has finished.
std::jthread startControl(Tree& tree, const Json& controller);
