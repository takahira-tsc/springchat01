import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import { CfnOutput, RemovalPolicy } from 'aws-cdk-lib';

export class CdkStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // --- Basic Infrastructure (VPC, Cluster, Cognito, DB, S3) ---
    const vpc = new ec2.Vpc(this, 'ChatAppVpc', { maxAzs: 2, natGateways: 1 });
    const cluster = new ecs.Cluster(this, 'ChatAppCluster', { vpc: vpc });
    const userPool = new cognito.UserPool(this, 'ChatAppUserPool', {
      userPoolName: 'chatapp-user-pool',
      selfSignUpEnabled: true,
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      userVerification: { emailStyle: cognito.VerificationEmailStyle.CODE },
      autoVerify: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const userPoolClient = new cognito.UserPoolClient(this, 'ChatAppUserPoolClient', { userPool: userPool });
    const chatTable = new dynamodb.Table(this, 'ChatHistoryTable', {
      tableName: 'ChatHistory',
      partitionKey: { name: 'SessionId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'MessageId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const knowledgeBaseBucket = new s3.Bucket(this, 'KnowledgeBaseBucket', { removalPolicy: RemovalPolicy.DESTROY, autoDeleteObjects: true });
    const vectorStoreBucket = new s3.Bucket(this, 'VectorStoreBucket', { removalPolicy: RemovalPolicy.DESTROY, autoDeleteObjects: true });

    // --- ECR Repositories ---
    const backendRepo = new ecr.Repository(this, 'BackendRepo', { removalPolicy: RemovalPolicy.DESTROY });
    const frontendRepo = new ecr.Repository(this, 'FrontendRepo', { removalPolicy: RemovalPolicy.DESTROY });

    // --- IAM Roles ---
    const taskRole = new iam.Role(this, 'EcsTaskRole', {
      assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'),
    });

    // --- Application Load Balancer ---
    const alb = new elbv2.ApplicationLoadBalancer(this, 'ALB', {
      vpc,
      internetFacing: true,
    });
    const listener = alb.addListener('HttpListener', { port: 80, open: true });

    // --- ECS Task Definitions ---
    // Backend Task Definition
    const backendTaskDefinition = new ecs.FargateTaskDefinition(this, 'BackendTaskDef', {
      memoryLimitMiB: 1024,
      cpu: 512,
      taskRole: taskRole,
    });
    backendTaskDefinition.addContainer('BackendContainer', {
      image: ecs.ContainerImage.fromEcrRepository(backendRepo), // Will be replaced by actual image in pipeline
      portMappings: [{ containerPort: 8080 }],
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'chatapp-backend' }),
    });

    // Frontend Task Definition
    const frontendTaskDefinition = new ecs.FargateTaskDefinition(this, 'FrontendTaskDef', {
      memoryLimitMiB: 512,
      cpu: 256,
    });
    frontendTaskDefinition.addContainer('FrontendContainer', {
      image: ecs.ContainerImage.fromEcrRepository(frontendRepo), // Assumes an NGINX-based image
      portMappings: [{ containerPort: 80 }],
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'chatapp-frontend' }),
    });

    // --- ECS Services ---
    const backendService = new ecs.FargateService(this, 'BackendService', {
      cluster,
      taskDefinition: backendTaskDefinition,
      desiredCount: 1,
      assignPublicIp: true, // For simplicity in dev; consider private subnets for production
    });

    const frontendService = new ecs.FargateService(this, 'FrontendService', {
      cluster,
      taskDefinition: frontendTaskDefinition,
      desiredCount: 1,
      assignPublicIp: true,
    });

    // --- ALB Routing ---
    const backendTargetGroup = listener.addTargets('BackendTarget', {
      port: 8080,
      targets: [backendService],
      priority: 1,
      conditions: [elbv2.ListenerCondition.pathPatterns(['/api/*'])],
      healthCheck: {
        path: '/actuator/health', // Assumes Spring Boot Actuator is/will be added
        interval: cdk.Duration.seconds(30),
      },
    });

    const frontendTargetGroup = listener.addTargets('FrontendTarget', {
      port: 80,
      targets: [frontendService],
    });

    // --- IAM Permissions ---
    chatTable.grantReadWriteData(taskRole);
    knowledgeBaseBucket.grantReadWrite(taskRole);
    vectorStoreBucket.grantReadWrite(taskRole);
    taskRole.addToPolicy(new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
      resources: ['arn:aws:bedrock:*::foundation-model/*'], // Grant access to all foundational models
    }));

    // --- Outputs ---
    new CfnOutput(this, 'VpcId', { value: vpc.vpcId });
    new CfnOutput(this, 'ClusterName', { value: cluster.clusterName });
    new CfnOutput(this, 'UserPoolId', { value: userPool.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: userPoolClient.userPoolClientId });
    new CfnOutput(this, 'ChatTableName', { value: chatTable.tableName });
    new CfnOutput(this, 'KnowledgeBaseBucketName', { value: knowledgeBaseBucket.bucketName });
    new CfnOutput(this, 'VectorStoreBucketName', { value: vectorStoreBucket.bucketName });
    new CfnOutput(this, 'BackendRepoUri', { value: backendRepo.repositoryUri });
    new CfnOutput(this, 'FrontendRepoUri', { value: frontendRepo.repositoryUri });
    new CfnOutput(this, 'LoadBalancerDns', { value: alb.loadBalancerDnsName });
  }
}
