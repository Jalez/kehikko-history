Feature: History find

  @UC-HISTORY-18
  Scenario: I search commits
    When I search commits
    Then matches are marked and navigable
