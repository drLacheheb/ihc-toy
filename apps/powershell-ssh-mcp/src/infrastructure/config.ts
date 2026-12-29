import { readSshRuntimeConfig, type SshRuntimeConfig } from '@ihc/ssh-core/config'

export function readRuntimeConfig(env: NodeJS.ProcessEnv): SshRuntimeConfig {
  return readSshRuntimeConfig(env, {
    os: 'windows',
    hostsEnvVar: 'SSH_HOSTS_JSON',
    hostsFileEnvVar: 'SSH_HOSTS_FILE'
  })
}
