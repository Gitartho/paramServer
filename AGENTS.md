# Repository Guidelines

## Project Structure

ParamServer is a C++ project. Preserve the existing project layout and build system. If the toolchain leaves the layout open, use `src/` for application code, `tests/` for automated tests, and `assets/` for static resources. Create each directory only when it has content.

## Local Development

Run these checks from the repository root before submitting changes.

- `git status --short` lists modified and untracked files.
- `git diff` shows unstaged changes.
- `git diff --check` checks unstaged changes for whitespace errors.
- `git diff --cached` shows the changes staged for the next commit.
- `git diff --cached --check` flags whitespace errors and leftover conflict markers in staged changes.

Use the existing build, run, and test commands. Document prerequisites and exact commands in `README.md` when missing or changed. Verify from a clean checkout when practical. Do not claim checks passed unless actually run.

## Coding Style and Naming

Use the chosen language’s standard formatter and indentation conventions. Commit shared formatter and linter settings alongside the first code that uses them. Give modules names that describe their responsibility. Keep unrelated formatting changes out of feature commits.

## C++ Readability and Complexity

The primary maintainer has a computational fluid mechanics and scientific computing background, with moderate experience in C++, Fortran, Python and MATLAB, but limited familiarity with advanced C++ idioms. Optimize code for this reader. Prefer straightforward, explicit code over clever, compact or highly generic implementations. Readability is more important than minimizing line count, provided correctness, performance and safety are preserved.

### Types, variables and naming

- Prefer explicit types to `auto`, including for function results, local variables and range-based loops. Inspect declarations to determine the actual type; never guess or change value/reference semantics just to avoid `auto`. Use `auto` only when an explicit type would be impractical or unsafe, and explain the exception.
- Declare one variable per statement. Initialize variables where they are declared.
- Use descriptive names consistent with the existing project. Conventional scientific names such as `dt`, `Kp`, `Ki`, `Kd` and `Cp` are acceptable; document their meaning and units when not obvious.
- Use named constants for physical parameters, time steps and meaningful limits. Keep time-step values and scheduling periods consistent.
- Prefer explicit JSON extraction, such as `.get<double>()`, when supported by the actual JSON library and equivalent to existing behavior. Use intermediate named variables instead of long chains of operations when this clarifies meaning.
- Retain appropriate `const`, references, ownership and lifetime semantics. Do not introduce copies merely to simplify syntax.

### Functions and control flow

- Prefer ordinary named functions with explicit parameter and return types. Use small helper functions for distinct, meaningful operations, not for every trivial statement.
- Prefer named functions over lambdas, especially for long worker loops or reusable logic. If a lambda is genuinely simpler or required by an API, keep it short, use explicit captures, and explain non-obvious lifetime or ownership requirements.
- Prefer ordinary `for`, `while`, `if` and `else` statements when clearer than complex algorithms or functional pipelines. Simple standard-library algorithms such as `std::clamp` are welcome when their purpose is clear.
- Always use braces for conditional and loop bodies. Avoid nested ternary expressions, comma-separated declarations and deeply nested expressions.
- Avoid introducing custom templates, metaprogramming, concepts, ranges pipelines, perfect forwarding, complex operator overloading or elaborate design patterns unless the task genuinely requires them. Ordinary standard-library containers and necessary library APIs are encouraged.
- Prefer simple functions and structs when adequate; use classes when they provide useful ownership, invariants or encapsulation. Do not add architectural layers solely for stylistic reasons.
- Include headers directly for the facilities used. Avoid broad `using namespace` directives; narrow aliases or literal namespaces are acceptable when useful.

### Comments and numerical code

- Keep the numerical algorithm easy to locate and follow. Separate input acquisition, validation, numerical computation and output publication when useful without fragmenting a simple routine.
- Explain governing equations, units, assumptions, discretization, sign conventions, numerical stability, tolerances and non-obvious implementation decisions where relevant.
- Explain why an operation is necessary rather than narrating obvious syntax. Add concise function descriptions for non-obvious interfaces, including inputs, outputs and side effects.
- Preserve numerically stable operations such as `std::expm1` and `std::lerp` when appropriate; explain them rather than replacing them with less accurate expressions merely for familiarity.

### Threading, resources and safety

- Retain RAII, standard containers, appropriate smart pointers, synchronization, and cooperative thread cancellation (including `std::jthread` and `std::stop_token` where already used). Explain unfamiliar mechanisms briefly rather than replacing them with unsafe alternatives.
- Make shared data, ownership, object lifetimes, thread startup and shutdown clear. Do not introduce detached threads, raw owning pointers or manual resource management for stylistic simplicity.
- Preserve locking, atomicity, coherent snapshots and publication semantics. Do not split a batched read or write into individual operations without checking its concurrency contract.
- Preserve control-loop timing, deadline scheduling, stop behavior and existing real-time constraints. Do not add blocking work, logging, allocation or extra synchronization to a time-critical loop without assessing its impact.
- Preserve validation, limits, interlocks and fail-safe behavior. Never bypass safety checks for readability.

### Refactoring existing code

- Treat readability refactoring as behavior-preserving, not as a rewrite or feature change. Inspect source files, headers, configuration, callers and tests before editing.
- Preserve public interfaces, variable paths, JSON schema, defaults, access permissions, equations, constants, update order, error behavior, thread safety and timing unless the user explicitly requests a change.
- Make small, reviewable changes, preferably one module at a time. Avoid unrelated formatting, dependency, language-standard or build-system changes.
- Identify existing defects separately. Do not silently fix them as part of a readability-only refactor; report them and request a separate change when needed.
- Establish a baseline build and tests before refactoring, when available. Compare outputs for the same inputs and initial conditions after each change. For control code, cover normal operation, limits, mode changes, timing and shutdown as applicable. Use justified floating-point tolerances.
- If a behavior cannot be verified, state what remains unverified. Never claim equivalence or safety solely because compilation succeeds.
- Do not commit, reset, discard or overwrite unrelated user changes without permission.

### Communication with the maintainer

- When an advanced C++ feature is necessary, explain in plain language what it does, why it is needed and any relevant ownership or performance implications.
- When reporting changes, summarize the files changed, the main implementation choices, any behavior changes, tests actually run and remaining uncertainties.
- Prefer complete, readable implementations over compressed snippets. Do not add excessive comments or abstraction just to satisfy these guidelines.

## Testing

Use the existing test framework if present. Add focused automated tests for new behavior and regression tests for refactoring where practical. Follow the framework’s file discovery conventions and name each test after the behavior it verifies. For example, a configuration parser test might be named `rejects_missing_port`.

## Commits and Pull Requests

Follow existing commit conventions. Otherwise, use short, imperative subjects such as `Add configuration parser`. Keep each commit focused on one change.

In pull requests, explain the purpose of the change, link any related issues, and list the checks you ran and their results. Flag any checks you skipped and explain why.
