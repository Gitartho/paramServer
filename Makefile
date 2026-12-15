sources := src/main.cpp src/server.cpp src/control.cpp

paramserver: $(sources) src/tree.hpp src/server.hpp src/control.hpp vendor/httplib.h vendor/json.hpp
	g++ -std=c++20 -Wall -Wextra -pthread -isystem vendor $(sources) -o $@

.PHONY: test run
test: paramserver
	python3 tests/test_server.py

run: paramserver
	./paramserver
