# Repository Guidelines

## Project Structure

ParamServer is at the initial setup stage. No application code, tests, or assets have been committed yet. Follow the chosen language’s standard project layout when adding the first module. If the toolchain leaves the layout open, use `src/` for application code, `tests/` for automated tests, and `assets/` for static resources. Create each directory only when it has content.

## Local Development

Run these checks from the repository root before submitting changes.

- `git status --short` lists modified and untracked files.
- `git diff --cached` shows the changes staged for the next commit.
- `git diff --cached --check` flags whitespace errors and leftover conflict markers in staged changes.

There are no build, run, or test commands yet. When introducing a toolchain, document prerequisites and exact setup, build, run, and test commands in `README.md`. Verify them from a clean checkout.

## Coding Style and Naming

Use the chosen language’s standard formatter and indentation conventions. Commit shared formatter and linter settings alongside the first code that uses them. Give modules names that describe their responsibility. Keep unrelated formatting changes out of feature commits.

## Testing

No test framework or coverage threshold is configured. Add automated tests with the first executable behavior. Follow the framework’s file discovery conventions and name each test after the behavior it verifies. For example, a configuration parser test might be named `rejects_missing_port`.

## Commits and Pull Requests

There is no commit history to establish a message convention. Use short, imperative subjects such as `Add configuration parser`. Keep each commit focused on one change.

In pull requests, explain the purpose of the change, link any related issues, and list the checks you ran and their results. Flag any checks you skipped and explain why.
