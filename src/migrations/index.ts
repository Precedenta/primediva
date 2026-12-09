import * as migration_20261208_231658_initial from './20261208_231658_initial';
import * as migration_20261209_092603_connector from './20261209_092603_connector';

export const migrations = [
  {
    up: migration_20261208_231658_initial.up,
    down: migration_20261208_231658_initial.down,
    name: '20261208_231658_initial'
  },
  {
    up: migration_20261209_092603_connector.up,
    down: migration_20261209_092603_connector.down,
    name: '20261209_092603_connector'
  },
];
