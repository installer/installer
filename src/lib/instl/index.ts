export { errorScript, generateMachineScript, generateScript } from "./generate";
export { machineScriptCommand, machineScriptUrl, scriptCommand, scriptUrl } from "./urls";
export {
  commandPlatforms,
  isPlatform,
  isValidOwner,
  isValidRepo,
  isValidVersion,
  parseMachineScriptRequest,
  parseScriptPlatform,
  parseScriptRequest,
  platforms,
  scriptFile,
  scriptPlatforms,
  type Action,
  type CommandPlatform,
  type MachineAction,
  type MachineScriptRequest,
  type ParseResult,
  type Platform,
  type RawScriptRequest,
  type ScriptFile,
  type ScriptPlatform,
  type ScriptRequest,
} from "./request";
export { commandParts, commandsFor, joinParts, platformNames, repoCommands, type CommandPart, type CommandPartKind, type ConfiguredCommand, type PlatformCommand, type RepoCommands, type ScriptCommand, type ScriptEnv } from "./commands";
export { environmentVariables, queryParameters, scriptOptions, type EnvironmentVariable, type QueryParameter, type ScriptOptions } from "./options";
export {
  domainOfOrigin,
  domains,
  hostRoutes,
  parseHost,
  primaryDomain,
  primaryOrigin,
  shortDomain,
  siteOrigin,
  subdomainOfHost,
  subdomainOrigin,
  subdomains,
  type Domain,
  type ParsedHost,
  type Subdomain,
  type VercelRoute,
} from "./hosts";
