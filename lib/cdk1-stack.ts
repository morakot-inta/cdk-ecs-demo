import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
// import * as sqs from 'aws-cdk-lib/aws-sqs';

export class Cdk1Stack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const vpc = new cdk.aws_ec2.Vpc(this, 'MyVpc', {
      maxAzs: 2, // Default is all AZs in the region
      natGateways: 1, // Number of NAT gateways to create
      subnetConfiguration: [
        {
          cidrMask: 24,
          name: 'Public',
          subnetType: cdk.aws_ec2.SubnetType.PUBLIC,
        },
        {
          cidrMask: 24,
          name: 'Private',
          subnetType: cdk.aws_ec2.SubnetType.PRIVATE_WITH_EGRESS,
        }
      ]
    });

    const bastion = new cdk.aws_ec2.BastionHostLinux(this, 'BastionHost', {
      vpc,
      instanceName: 'BastionHost',
      instanceType: new cdk.aws_ec2.InstanceType('t4g.micro'),
      machineImage: cdk.aws_ec2.MachineImage.latestAmazonLinux2023({
        cpuType: cdk.aws_ec2.AmazonLinuxCpuType.ARM_64,
      }),
      securityGroup: new cdk.aws_ec2.SecurityGroup(this, 'BastionSecurityGroup', {
        vpc,
        allowAllOutbound: true,
        description: 'Security group for bastion host',
      }),
    });
    bastion.connections.allowFromAnyIpv4(cdk.aws_ec2.Port.tcp(22), 'Allow SSH access from anywhere');

    const ecs = new cdk.aws_ecs.Cluster(this, 'EcsCluster', {
      vpc,
      clusterName: 'MyEcsCluster',
      containerInsights: true, // Enable container insights for monitoring
    });

    // create Fargate task definition
    const taskDefinition = new cdk.aws_ecs.FargateTaskDefinition(this, 'TaskDef', {
      cpu: 256,
      memoryLimitMiB: 512,
      taskRole: new cdk.aws_iam.Role(this, 'TaskRole', {
        assumedBy: new cdk.aws_iam.ServicePrincipal('ecs-tasks.amazonaws.com'),
        managedPolicies: [
          cdk.aws_iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore'),
        ],
      }),
    });

    taskDefinition.addContainer('AppContainer', {
      image: cdk.aws_ecs.ContainerImage.fromRegistry('nginx:latest'),
      portMappings: [{ containerPort: 80 }],
      logging: cdk.aws_ecs.LogDrivers.awsLogs({ streamPrefix: 'ecs' }),
    });

    // add ecs service fargate
    const ecsService = new cdk.aws_ecs.FargateService(this, 'EcsService', {
      cluster: ecs,
      taskDefinition,
      vpcSubnets: {
        subnetType: cdk.aws_ec2.SubnetType.PRIVATE_WITH_EGRESS,
      },
      assignPublicIp: false, // Fargate tasks in private subnets do not need
      desiredCount: 1, // Number of tasks to run
      enableExecuteCommand: true, // Enable ECS Exec for debugging
      securityGroups: [
        new cdk.aws_ec2.SecurityGroup(this, 'EcsServiceSecurityGroup', {
          vpc,
          allowAllOutbound: true,
          description: 'Security group for ECS service',
        })
      ],
    });
    ecsService.connections.allowFromAnyIpv4(cdk.aws_ec2.Port.tcp(80), 'Allow HTTP access from anywhere');

    // alb
    const alb = new cdk.aws_elasticloadbalancingv2.ApplicationLoadBalancer(this, 'Alb', {
      vpc,
      internetFacing: true,
      loadBalancerName: 'MyAlb',
    });
    const listener = alb.addListener('Listener', {
      port: 80,
      open: true, // Allow public access
    });

    // add default response to return a simple text
    listener.addAction('Default', {
      action: cdk.aws_elasticloadbalancingv2.ListenerAction.fixedResponse(200, {
        contentType: 'text/plain',
        messageBody: 'Hello from CDK!',
      }),
    });

    // add listener rule if host header is 'example.com' forwards to ecs service
    listener.addTargets('EcsTargets', {
      port: 80,
      targets: [ecsService],
      priority: 10, // Priority of the rule
      conditions: [
        cdk.aws_elasticloadbalancingv2.ListenerCondition.hostHeaders(['example.com']),
      ],
    });
  }}