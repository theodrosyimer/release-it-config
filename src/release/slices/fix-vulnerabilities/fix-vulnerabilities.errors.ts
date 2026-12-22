/** What `release-it-config vulnerability fix` refuses, changing nothing: the run is red. */
export class AuditUnreadableError {
  readonly _tag = 'AuditUnreadableError'
  readonly code = 'audit-unreadable'
  readonly problem = 'pnpm could not read the vulnerabilities of the dependencies'
  readonly fix = 'read what pnpm audit --json answers, then run the workflow again'
}
