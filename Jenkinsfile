// Every branch and pull request is tested. Only main publishes images to ECR.
pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        timeout(time: 60, unit: 'MINUTES')
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    environment {
        AWS_DEFAULT_REGION = 'ap-southeast-1'
    }

    stages {
        stage('Test') {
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
            when { branch 'main' }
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
Commit: $GIT_COMMIT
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
