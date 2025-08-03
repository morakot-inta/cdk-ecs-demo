aws ecs execute-command \
  --cluster MyEcsCluster \
  --task  arn:aws:ecs:ap-southeast-1:058264383156:task/MyEcsCluster/15d2ba9c867f4da0a2ff4d53adb55665 \
  --container AppContainer \
  --interactive \
  --command "/bin/sh"