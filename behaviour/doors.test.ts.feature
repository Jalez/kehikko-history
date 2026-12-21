Feature: History doors

  @UC-HISTORY-11
  Scenario: I try switching branches with local changes
    When I try switching branches with local changes
    Then the refusal names affected files

  @UC-HISTORY-12
  Scenario: I switch with a clean tree
    When I switch with a clean tree
    Then the requested checkout succeeds

  @UC-HISTORY-13
  Scenario: I explicitly confirm restoring a modified file
    When I explicitly confirm restoring a modified file
    Then the restore proceeds

  @UC-HISTORY-14
  Scenario: I read both histories
    When I read both histories
    Then neither repository is initialized by reading

  @UC-HISTORY-15
  Scenario: I commit selected changes
    When I commit selected changes
    Then only untracked paths need adding

  @UC-HISTORY-16
  Scenario: I discard selected files
    When I discard selected files
    Then a scoped stash keeps them recoverable
