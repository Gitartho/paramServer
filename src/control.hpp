#pragma once

#include "tree.hpp"
#include <thread>

std::jthread startControl(Tree& tree, const Json& controller);
