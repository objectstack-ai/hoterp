#!/bin/bash
# the command lines of the runs that have no script of their own. $1 = address of the server, $2 = its database
cd "$(dirname "$0")/../s2" || exit; export O=$1 DB=$2
node roles.mjs            # check 4, rights
node leaks.mjs            # check 4, prices
ROUNDS=10 node races.mjs  # check 5
node speed.mjs            # check 6, on the volume: orders, movements, lists
node agent.mjs            # check 9
node say-zh.mjs           # check 11, refusals in Chinese
