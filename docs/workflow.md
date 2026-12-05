# Synthetic marketing and enrollment demonstration

Create a fictional campaign from **Marketing workflows** and select the Marketing Assistant. Run the fixture drafts for territory intelligence, campaign strategy and content. An administrator must approve the completed draft before issuing the synthetic referral. Record the mock inquiry and enrollment, then inspect the matched affiliate and the execution, usage and audit records. The route operates against one active synthetic institution at a time.

The shared runtime applies existing skill and tool permissions, the active assistant policy, tenant-specific knowledge access and execution limits. The run records the exact skill versions and assistant configuration. In the standalone workflow test, a seeded marketer runs the draft and an administrator reviews it.

The workflow state machine is deterministic. A referral is scoped to one campaign. Inquiry and enrollment events identify the same referral. The local adapter emits stable synthetic event IDs so repeated actions return existing records. Enrollment is accepted only after an inquiry. Attribution requires both events to match the campaign referral. Review is attributed to the administrator and exact execution. The audit trail records each state change.

## Trust boundaries

- The tenant, affiliate and reviewer come from the application identity. User-supplied campaign text remains untrusted data. Marketers see their campaigns and perform their own drafting. Administrators inspect the institute's campaigns and review completed drafts. Inactive memberships and assignments outside Marketing fail closed.
- Drafting executes only the fixed three-step Marketing sequence and cannot use an assistant from another tenant. The workflow accepts only the fixture provider. Mutation routes use the application's same-origin JSON gate.
- The synthetic adapter records prototype events locally. It does not send notifications, publish campaigns, verify enrollment or calculate compensation. A fixture attribution result is not evidence of an actual student, enrollment or payable commission.
- A future connector needs an approved source of verified enrollment, authenticated event delivery and a documented reconciliation policy. External event acceptance, abuse limits and production-scale review require independent implementation and validation.
