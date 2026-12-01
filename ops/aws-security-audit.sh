#!/bin/sh
# Read-only AWS posture check for the Fendora pilot.  Makes no changes.
# Run with the restricted operator identity (aws sso login --profile fendora-operator):
#   AWS_PROFILE=fendora-operator ops/aws-security-audit.sh
# Prints PASS/WARN/FAIL lines; exit code 1 if any FAIL.  Output contains
# resource IDs only, no secrets.
set -eu
region="${AWS_REGION:-us-east-1}"
db="${FENDORA_DB_INSTANCE:-fendora-pilot-pg}"
command -v aws >/dev/null 2>&1 || { echo "aws CLI is required." >&2; exit 2; }
fail=0
pass() { printf 'PASS %s\n' "$1"; }
warn() { printf 'WARN %s\n' "$1"; }
bad()  { printf 'FAIL %s\n' "$1"; fail=1; }

caller="$(aws sts get-caller-identity --query Arn --output text)"
case "$caller" in
  *:root) bad "Running as the account root identity; use the fendora-operator SSO role." ;;
  *) pass "Caller is not root ($caller)" ;;
esac

summary="$(aws iam get-account-summary --query 'SummaryMap.[AccountMFAEnabled,AccountAccessKeysPresent]' --output text 2>/dev/null || echo 'unknown unknown')"
set -- $summary
[ "$1" = "1" ] && pass "Root MFA enabled" || bad "Root MFA is not enabled (or not readable)"
[ "$2" = "0" ] && pass "No root access keys" || bad "Root access keys exist; delete them after the operator role works"

# RDS exposure, encryption, backups and deletion protection.
set -- $(aws rds describe-db-instances --region "$region" --db-instance-identifier "$db" \
  --query 'DBInstances[0].[PubliclyAccessible,StorageEncrypted,BackupRetentionPeriod,DeletionProtection,MultiAZ,AutoMinorVersionUpgrade]' --output text)
[ "$1" = "False" ] && pass "RDS not publicly accessible" || bad "RDS PubliclyAccessible=$1"
[ "$2" = "True" ] && pass "RDS storage encrypted" || bad "RDS storage not encrypted"
[ "$3" -ge 7 ] 2>/dev/null && pass "RDS backup retention $3 days" || warn "RDS backup retention is $3 days (recommend >= 7)"
[ "$4" = "True" ] && pass "RDS deletion protection on" || warn "RDS deletion protection off (enable; reversible, no cost)"
[ "$5" = "True" ] && pass "RDS Multi-AZ" || warn "RDS single-AZ (acceptable for pilot; Multi-AZ is billable, needs approval)"

latest="$(aws rds describe-db-snapshots --region "$region" --db-instance-identifier "$db" \
  --query 'reverse(sort_by(DBSnapshots,&SnapshotCreateTime))[0].SnapshotCreateTime' --output text 2>/dev/null || echo None)"
[ "$latest" != "None" ] && pass "Latest RDS snapshot $latest" || bad "No RDS snapshot found"

# Security groups attached to the database must not be open to the internet.
for sg in $(aws rds describe-db-instances --region "$region" --db-instance-identifier "$db" \
  --query 'DBInstances[0].VpcSecurityGroups[].VpcSecurityGroupId' --output text); do
  open="$(aws ec2 describe-security-groups --region "$region" --group-ids "$sg" \
    --query "SecurityGroups[0].IpPermissions[?IpRanges[?CidrIp=='0.0.0.0/0'] || Ipv6Ranges[?CidrIpv6=='::/0']].FromPort" --output text)"
  [ -z "$open" ] && pass "DB security group $sg has no internet ingress" || bad "DB security group $sg open to internet on ports: $open"
done

# Any instance security group allowing SSH from anywhere.
ssh_open="$(aws ec2 describe-security-groups --region "$region" \
  --query "SecurityGroups[?IpPermissions[?FromPort==\`22\` && (IpRanges[?CidrIp=='0.0.0.0/0'] || Ipv6Ranges[?CidrIpv6=='::/0'])]].GroupId" --output text)"
[ -z "$ssh_open" ] && pass "No security group allows SSH from 0.0.0.0/0" || bad "SSH open to internet in: $ssh_open (use SSM Session Manager instead)"

# Tunnel connector instance should be reachable via SSM and tagged for the operator policy.
conn="$(aws ec2 describe-instances --region "$region" --filters Name=tag:fendora-role,Values=tunnel-connector Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].[InstanceId,MetadataOptions.HttpTokens,PublicIpAddress]' --output text)"
if [ -z "$conn" ]; then warn "No running instance tagged fendora-role=tunnel-connector (tag the connector so the operator policy applies)";
else
  echo "$conn" | while read -r id tokens ip; do
    [ "$tokens" = "required" ] && pass "Connector $id enforces IMDSv2" || warn "Connector $id IMDSv2 not required"
    [ "$ip" = "None" ] && pass "Connector $id has no public IPv4" || warn "Connector $id has public IPv4 (outbound-only tunnel needs no inbound rules)"
  done
fi

exit "$fail"
