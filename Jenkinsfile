// Every branch and pull request is tested. main also publishes images to ECR
// and, after manual approval, releases them to EKS.
//
// To roll back: Build with Parameters on main, and set ROLLBACK_TAG.
pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        timeout(time: 90, unit: 'MINUTES')
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    parameters {
        string(
            name: 'ROLLBACK_TAG',
            defaultValue: '',
            description: 'Leave empty for a normal build. Set an existing ECR tag (sha-<commit>) to release it again without testing or building.'
        )
    }

    environment {
        AWS_DEFAULT_REGION = 'ap-southeast-1'
        EKS_CLUSTER = 'dcjewelry-eks'
        PLATFORM_REPOSITORY = 'https://github.com/chinhtruong107/DC-Jewelry-K3s-Platform.git'
    }

    stages {
        stage('Test') {
            when { expression { !params.ROLLBACK_TAG?.trim() } }
            parallel {
                stage('Backend') {
                    agent {
                        dockerfile {
                            dir 'backend'
                            filename 'Dockerfile.ci'
                            reuseNode true
                        }
                    }
                    environment {
                        COMPOSER_HOME = '/tmp/composer'
                    }
                    steps {
                        dir('backend') {
                            sh 'composer install --no-interaction --prefer-dist'
                            sh 'cp .env.example .env'
                            sh 'php artisan key:generate'
                            sh './vendor/bin/pint --test'
                            sh 'php artisan test --log-junit=junit.xml'
                        }
                    }
                    post {
                        always {
                            junit testResults: 'backend/junit.xml', allowEmptyResults: true
                        }
                    }
                }

                stage('Frontend') {
                    agent {
                        docker {
                            image 'node:20'
                            reuseNode true
                        }
                    }
                    environment {
                        npm_config_cache = '/tmp/.npm'
                        NEXT_TELEMETRY_DISABLED = '1'
                    }
                    steps {
                        dir('frontend') {
                            sh 'npm ci'
                            sh 'npm run lint'
                            sh 'npm run build'
                        }
                    }
                }
            }
        }

        stage('Build and push images') {
            when {
                branch 'main'
                expression { !params.ROLLBACK_TAG?.trim() }
            }
            steps {
                // Remove .env, vendor, node_modules, and other test output so
                // that none of it can be copied into an image.
                sh 'git clean -ffdx'

                // AWS credentials come from the Control Node IAM role.
                sh '''
                    set -eu
                    ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
                    REGISTRY="$ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com"
                    TAG="sha-$GIT_COMMIT"

                    aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"

                    for APP in backend frontend; do
                        REPOSITORY="dc-jewelry-$APP"
                        IMAGE="$REGISTRY/$REPOSITORY:$TAG"

                        # ECR tags are immutable, so a rebuild of the same
                        # commit must reuse the image that already exists.
                        EXISTING=$(aws ecr batch-get-image \
                            --repository-name "$REPOSITORY" \
                            --image-ids imageTag="$TAG" \
                            --query 'length(images)' --output text)
                        if [ "$EXISTING" != "0" ]; then
                            echo "$IMAGE already exists; skipping."
                            continue
                        fi

                        # Without attestations each build is one ECR entry, not three,
                        # so the lifecycle policy keeps the full number of releases.
                        docker build --provenance=false --sbom=false --tag "$IMAGE" "./$APP"
                        docker push "$IMAGE"
                    done

                    docker logout "$REGISTRY"
                '''
            }
        }

        stage('Deploy to EKS') {
            when { branch 'main' }
            steps {
                script {
                    env.RELEASE_TAG = params.ROLLBACK_TAG?.trim() ?: "sha-${env.GIT_COMMIT}"
                }
                timeout(time: 30, unit: 'MINUTES') {
                    input message: "Deploy ${env.RELEASE_TAG} to production?", ok: 'Deploy'
                }
                // Cluster access also comes from the Control Node IAM role.
                sh '''
                    set -eu
                    export KUBECONFIG="$WORKSPACE/.kubeconfig"
                    aws eks update-kubeconfig --name "$EKS_CLUSTER"

                    rm -rf platform
                    git clone --depth 1 "$PLATFORM_REPOSITORY" platform
                    IMAGE_TAG="$RELEASE_TAG" bash platform/scripts/deploy.sh aws-domain
                '''
            }
        }
    }

    post {
        always {
            // A Telegram failure must not change the build result.
            catchError(buildResult: 'SUCCESS', stageResult: 'UNSTABLE') {
                withCredentials([
                    string(credentialsId: 'telegram-bot-token', variable: 'TELEGRAM_BOT_TOKEN'),
                    string(credentialsId: 'telegram-chat-id', variable: 'TELEGRAM_CHAT_ID')
                ]) {
                    withEnv(["RESULT=${currentBuild.currentResult}"]) {
                        sh '''
                            MESSAGE="Jenkins $RESULT
Job: $JOB_NAME #$BUILD_NUMBER
Version: ${RELEASE_TAG:-sha-$GIT_COMMIT}
Log: $BUILD_URL"
                            curl -fsS -o /dev/null -X POST \
                                "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage" \
                                --data-urlencode "chat_id=$TELEGRAM_CHAT_ID" \
                                --data-urlencode "text=$MESSAGE"
                        '''
                    }
                }
            }
        }
        cleanup {
            cleanWs()
        }
    }
}
