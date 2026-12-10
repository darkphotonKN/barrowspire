/*
Package quest is the quest module: quest definitions, each character's quest
state and progress, and the quest commands (accept, abandon, turn in).
FS-VHYYH; ADR-0121, ADR-0122, ADR-0123.

It learns what happened in the game only as a subscriber of the fact outlet
(package facts) and is reached otherwise only through the player's quest
commands. No package imports it except the startup wiring that builds it and
subscribes it (FS-VHYYH §B R18); boundary_test.go fails the build otherwise.
*/
package quest
