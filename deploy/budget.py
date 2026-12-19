"""Create one account-wide gross AWS cost budget using a deployment profile."""
import argparse
import boto3

parser = argparse.ArgumentParser()
parser.add_argument("--profile", required=True)
parser.add_argument("--email", required=True)
args = parser.parse_args()
session = boto3.Session(profile_name=args.profile, region_name="us-east-1")
account = session.client("sts").get_caller_identity()["Account"]
if account != "236779050703":
    raise SystemExit("Wrong AWS account")
client = session.client("budgets")
name = "AndaazSe-Monthly"
notifications = [
    dict(Notification=dict(NotificationType="ACTUAL", ComparisonOperator="GREATER_THAN",
                           ThresholdType="ABSOLUTE_VALUE", Threshold=t),
         Subscribers=[dict(SubscriptionType="EMAIL", Address=args.email)])
    for t in (5, 10, 20)
]
client.create_budget(
    AccountId=account,
    Budget=dict(BudgetName=name, BudgetLimit=dict(Amount="20", Unit="USD"),
                TimeUnit="MONTHLY", BudgetType="COST", CostTypes=dict(IncludeCredit=False)),
    NotificationsWithSubscribers=notifications,
)
for entry in notifications:
    targets = client.describe_subscribers_for_notification(
        AccountId=account, BudgetName=name, Notification=entry["Notification"]
    )["Subscribers"]
    if entry["Subscribers"][0] not in targets:
        raise SystemExit("Check the subscriber in AWS Budgets")
print("Verified actual monthly cost email thresholds at $5, $10 and $20 before credits.")
