#!/bin/bash
docker exec -i hoterp-db-1 psql -U objectstack -d $1 -At -F' | ' -c "$2"
