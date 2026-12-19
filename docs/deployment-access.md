# Andaaz Se deployment access

Use account 236779050703 and us-east-1. A teammate with delegated IAM permissions can perform the one-time setup. No root credentials, AdministratorAccess, long-lived keys or changes to the existing developer policy are required. Do not create a new IAM user called andaazse-deploy. That name refers to a local CLI profile.

## AWS Console setup

1. Open [IAM Roles](https://console.aws.amazon.com/iam/home#/roles). Check for existing AndaazSeRuntime and AndaazSeDeploy roles before creating them. If present, review their trust, permissions and any boundaries before reuse. Do not overwrite unrelated roles.
2. Choose **Create role → Custom trust policy**. Replace the editor content with [runtime-trust.json](../deploy/runtime-trust.json). Continue without selecting a managed policy. Name it **AndaazSeRuntime** and create it at the default path.
3. Open that role, choose **Permissions → Add permissions → Create inline policy → JSON**. Paste [role-policy.json](../deploy/role-policy.json), choose Next, name it **AndaazSeMedia**, and create it. Only EC2 assumes this role. It streams to Transcribe and accesses objects in the existing S3 prefix.
4. Repeat step 2 with [deployment-trust.json](../deploy/deployment-trust.json) and role name **AndaazSeDeploy**. Only the existing same-account IAM user andaazse-developer is named in the trust. Use MFA on the developer console login. The trust itself does not enforce MFA. A permissions boundary, explicit deny or organization policy can still block this.
5. Repeat step 3 on **AndaazSeDeploy** using [deployment-policy.json](../deploy/deployment-policy.json). Name the inline policy **AndaazSeLaunch**. Leave all other policies off this role. The operator creating the roles needs scoped IAM role creation and inline-policy permissions. Do not delegate those permissions to either new role.
6. Confirm the deployment role has no S3, Transcribe, IAM policy-editing or role-creation grants. The deployment operator can control an EC2 host and indirectly use the runtime credentials on that host. Treat this as privileged access. Remove the deployment trust when ongoing deployment access is no longer needed.

## PowerShell profile

The local profile has already been written on the project laptop. To reproduce it on a workstation with the same existing developer login, use these commands.

```powershell
aws configure set role_arn arn:aws:iam::236779050703:role/AndaazSeDeploy --profile andaazse-deploy
aws configure set source_profile andaazse-dev --profile andaazse-deploy
aws configure set region us-east-1 --profile andaazse-deploy
```

Refresh the source session with `aws login --profile andaazse-dev` only if expired. Select the developer user. Verify with these read-only calls.

```powershell
aws sts get-caller-identity --profile andaazse-deploy --query Arn
aws iam get-role --role-name AndaazSeRuntime --profile andaazse-deploy --query Role.Arn
aws ec2 describe-subnets --subnet-ids subnet-0b62ed17ad41674d7 --profile andaazse-deploy --query 'Subnets[0].[VpcId,MapPublicIpOnLaunch]'
aws freetier get-account-plan-state --profile andaazse-deploy --query accountPlanType
```

Expect an STS ARN containing assumed-role/AndaazSeDeploy/. If access fails, check the account, case-sensitive role name, default path, exact developer principal and organization restrictions. Do not share credentials or expand access to administrator. The AWS Billing console may require separate account-level IAM access. Use the API checks for this profile.

## Permissions and launch contract

The repository has a budget creation script and a manual EC2 host guide. There is no original automated EC2 provisioner. The following contract supersedes the older x86 example for this profile.

- Run deploy/budget.py with --profile andaazse-deploy and --email followed by the approved address. It creates one account-wide pre-credit cost budget called AndaazSe-Monthly with actual spending alerts at $5, $10 and $20. Check for an existing budget first with describe-budget using that exact name. AWS bundles changes to the named budget under ModifyBudget. No other budget or billing edits are granted. Billing and Free Tier reads are account-wide.
- Use GetInstanceProfile for AndaazSeRuntime. If absent, create the same-named empty profile and add only the existing AndaazSeRuntime role. Wait for propagation. Pass the profile at launch. Attaching roles to arbitrary running instances is intentionally excluded.
- Verify the route to an internet gateway and t4g.small availability for subnet-0b62ed17ad41674d7 in vpc-090c45a2715d16904. Use DescribeImages with owner amazon to resolve the latest standard Amazon Linux 2023 arm64 AMI. No SSM parameter lookup is granted.
- Import a locally generated SSH public key named andaazse-deploy. Create a dedicated security group in that VPC. Tag both at creation with Project=AndaazSe. Allow TCP 80 and 443 publicly and TCP 22 only from the administrator's current public IPv4 /32. Do not tag individual ingress rules. The IAM grant scopes the group, not port numbers. Never share this group with unrelated hosts.
- Launch one on-demand t4g.small with default tenancy, standard CPU credits, the tagged key and group, public IPv4 via the subnet, an encrypted 16 GiB gp3 root at 3000 IOPS and 125 MiB/s, IMDSv2 required, endpoint enabled and hop limit 2. Tag both instance and volume on creation with Project=AndaazSe. Only optional Name tags are also allowed. Use a stable client token and check for existing tagged hosts before retrying. Run the exact launch request with --dry-run first. DryRunOperation indicates permission only. IAM does not cap total host count or spending.
- Use a prebuilt ARM64 image per [hosting notes](hackathon-hosting.md). Use the existing Compose configuration with --no-build. No Elastic IP, paid DNS, load balancer, custom KMS key, instance termination or general teardown permissions are included. An auto-assigned IP can change after stop/start. Update DNS accordingly. Use a separately authorized operator for teardown or ingress changes requiring revocation.

## DuckDNS

On the laptop, open the ignored project-root .env.duckdns in a text editor. Fill only DUCKDNS_TOKEN= with the token from your DuckDNS account. Keep it out of the app .env, container, runtime.env, logs, command history and Git. Use only a local HTTPS updater for andaazse.duckdns.org after verifying the allocated EC2 address. Check public DNS before starting Caddy. Register the following exact Google Web client redirect only after confirming hostname control.

```text
https://andaazse.duckdns.org/api/auth/social/google/callback
```

Keep existing localhost redirect entries. Test production login with a real account after TLS works.

References include [AWS CLI login](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html), [PassRole](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html), [Budgets permissions](https://docs.aws.amazon.com/service-authorization/latest/reference/list_budgets.html) and [EC2 service authorization](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonec2.html).
