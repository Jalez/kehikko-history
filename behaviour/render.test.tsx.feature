Feature: History render

  @UC-HISTORY-1
  Scenario: I open two repositories
    When I open two repositories
    Then I can switch between them

  @UC-HISTORY-2
  Scenario: I inspect uncommitted changes
    When I inspect uncommitted changes
    Then each file shows its change in words

  @UC-HISTORY-3
  Scenario: I select files to commit
    When I select files to commit
    Then the form names them and requires a message

  @UC-HISTORY-4
  Scenario: I commit from a single row
    When I commit from a single row
    Then only that file is included

  @UC-HISTORY-5
  Scenario: I prepare to discard files
    When I prepare to discard files
    Then the dialog names what will be discarded

  @UC-HISTORY-6
  Scenario: I restore a historical file
    When I restore a historical file
    Then the action needs confirmation

  @UC-HISTORY-7
  Scenario: I open an untracked data folder
    When I open an untracked data folder
    Then I can choose to start history

  @UC-HISTORY-8
  Scenario: I press Push and Pull
    When I press Push and Pull
    Then each invokes its own operation once

  @UC-HISTORY-9
  Scenario: I open a branch without upstream
    When I open a branch without upstream
    Then I can publish it before pulling

  @UC-HISTORY-10
  Scenario: I reopen the page
    When I reopen the page
    Then the saved tab returns
