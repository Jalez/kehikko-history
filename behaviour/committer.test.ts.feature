Feature: History committer

  @UC-HISTORY-17
  Scenario: I make several edits in quick succession
    When I make several edits in quick succession
    Then one automatic commit follows the quiet period
