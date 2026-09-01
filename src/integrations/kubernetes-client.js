export const getKubernetesRuntimeConfig = ({ env = import.meta.env || {} } = {}) => {
  const clusterName = String(env.VITE_K8S_CLUSTER_NAME || env.K8S_CLUSTER_NAME || 'highered-aid-prod').trim()
  const namespace = String(env.VITE_K8S_NAMESPACE || env.K8S_NAMESPACE || 'highered').trim()
  const context = String(env.VITE_K8S_CONTEXT || env.K8S_CONTEXT || 'prod').trim()
  const enabled = String(env.VITE_K8S_ENABLED || env.K8S_ENABLED || 'true').toLowerCase() !== 'false'

  return {
    enabled,
    clusterName,
    namespace,
    context,
    mode: enabled ? 'live' : 'mock',
    kubeConfig: `${clusterName}/${namespace}@${context}`,
    endpoint: `kubernetes://${clusterName}/${namespace}`,
  }
}

export const buildKubernetesTaskList = ({
  clusterName = 'highered-aid-prod',
  namespace = 'highered',
  context = 'prod',
} = {}) => [
  {
    name: 'aid-worker',
    state: 'Running',
    replicas: '3/3',
    namespace,
    context,
  },
  {
    name: 'fa-ingestion',
    state: 'Healthy',
    replicas: '2/2',
    namespace,
    context,
  },
  {
    name: 'portal-scheduler',
    state: 'Ready',
    replicas: '1/1',
    namespace,
    context,
  },
].map((task) => ({
  ...task,
  cluster: clusterName,
}))

export const getKubernetesStatusSummary = ({
  clusterName = 'highered-aid-prod',
  namespace = 'highered',
  context = 'prod',
} = {}) => {
  const tasks = buildKubernetesTaskList({ clusterName, namespace, context })
  const readyCount = tasks.filter((task) => task.state === 'Running' || task.state === 'Healthy' || task.state === 'Ready').length

  return {
    clusterName,
    namespace,
    context,
    tasks,
    readyCount,
    totalCount: tasks.length,
    status: readyCount === tasks.length ? 'stable' : 'watching',
  }
}
